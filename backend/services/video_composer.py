"""
Video composer - combines video, subtitles, and TTS audio using FFmpeg.
Supports horizontal/vertical videos, codec/bitrate control.
"""
import asyncio
import json
import os
from typing import Callable, List, Optional

from models.schemas import TranslatedSegment, TTSSegmentResult
from services.subtitle_formatter import generate_ass_subtitle


async def compose_final_video(
    video_path: str,
    translated_segments: List[TranslatedSegment],
    tts_segments: List[TTSSegmentResult] = None,
    output_path: str = "output.mp4",
    subtitle_position: str = "bottom",
    bilingual: bool = False,
    include_tts: bool = True,
    tts_volume: float = 1.0,
    original_volume: float = 0.15,
    codec: str = "auto",
    bitrate: str = "auto",
    resolution: str = "original",
    aspect_ratio: str = "original",
    subtitle_style=None,
    video_config=None,
    progress_callback: Optional[Callable] = None,
) -> dict:
    """Compose final video with subtitles and dubbed audio."""
    if progress_callback:
        await progress_callback(0.05, "Preparing composition...")

    # Get video info
    info = await _get_video_info(video_path)
    width = info["width"]
    height = info["height"]
    duration = info["duration"]

    # Calculate target dimensions
    target_width, target_height = _calculate_dimensions(width, height, resolution, aspect_ratio)

    work_dir = os.path.dirname(output_path)
    os.makedirs(work_dir, exist_ok=True)

    # Generate ASS subtitle file using target dimensions
    ass_content = generate_ass_subtitle(
        segments=translated_segments,
        video_width=target_width,
        video_height=target_height,
        position=subtitle_position,
        bilingual=bilingual,
        style_config=subtitle_style,
    )
    ass_path = os.path.join(os.path.dirname(video_path), "subtitles.ass")
    with open(ass_path, "w", encoding="utf-8") as f:
        f.write(ass_content)

    if progress_callback:
        await progress_callback(0.1, "Subtitles generated...")

    # Build FFmpeg command
    cmd = ["ffmpeg", "-y", "-i", video_path]

    filter_parts = []
    audio_inputs = []
    input_idx = 1  # 0 is the video

    # Add TTS audio segments
    if include_tts and tts_segments:
        if progress_callback:
            await progress_callback(0.15, "Merging TTS audio...")

        # Create a concat file for TTS segments with silence gaps
        tts_audio = await _merge_tts_segments(tts_segments, duration, os.path.dirname(video_path))
        if tts_audio:
            cmd.extend(["-i", tts_audio])
            audio_inputs.append(input_idx)
            input_idx += 1

    # Subtitle filter (burn into video)
    ass_escaped = ass_path.replace("\\", "/").replace(":", "\\:")
    filter_parts.append(f"ass='{ass_escaped}'")

    # Build filter complex
    
    # 1. Scale and pad
    if target_width != width or target_height != height:
        scale_pad = f"scale={target_width}:{target_height}:force_original_aspect_ratio=decrease,pad={target_width}:{target_height}:(ow-iw)/2:(oh-ih)/2"
        filter_parts.insert(0, scale_pad)
        
    if filter_parts:
        vf = ",".join(filter_parts)
        cmd.extend(["-vf", vf])

    # Audio mixing
    if audio_inputs:
        # Mix original audio (lowered) with TTS audio using user-specified volumes
        orig_vol = max(0.0, min(original_volume, 1.0))
        dub_vol = max(0.0, min(tts_volume, 2.0))
        cmd.extend([
            "-filter_complex",
            f"[0:a]volume={orig_vol:.2f}[orig];[1:a]volume={dub_vol:.2f}[tts];[orig][tts]amix=inputs=2:duration=first[aout]",
            "-map", "0:v",
            "-map", "[aout]",
        ])
    else:
        cmd.extend(["-map", "0:v", "-map", "0:a"])

    # Codec settings
    resolved_codec = _resolve_codec(codec)
    cmd.extend(["-c:v", resolved_codec])

    # Bitrate settings
    if bitrate and bitrate != "auto":
        cmd.extend(["-b:v", bitrate])
    else:
        # Auto bitrate based on resolution
        auto_br = _auto_bitrate(width, height)
        cmd.extend(["-b:v", auto_br])

    cmd.extend(["-c:a", "aac", "-b:a", "192k"])
    cmd.append(output_path)

    if progress_callback:
        await progress_callback(0.2, "Encoding video...")

    # Run FFmpeg
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )

    while True:
        line = await proc.stdout.readline()
        if not line:
            break
        line_str = line.decode().strip()
        if "time=" in line_str and duration > 0:
            try:
                time_str = line_str.split("time=")[1].split(" ")[0]
                parts = time_str.split(":")
                current = float(parts[0]) * 3600 + float(parts[1]) * 60 + float(parts[2])
                pct = min(current / duration, 1.0)
                if progress_callback:
                    await progress_callback(0.2 + pct * 0.8, f"Encoding: {int(pct * 100)}%")
            except (ValueError, IndexError):
                pass

    await proc.wait()

    if proc.returncode != 0:
        raise RuntimeError("FFmpeg encoding failed")

    file_size = os.path.getsize(output_path)

    if progress_callback:
        await progress_callback(1.0, "Video composition complete!")

    return {
        "video_id": os.path.basename(output_path).split("_")[0],
        "output_path": output_path,
        "duration": duration,
        "file_size": file_size,
    }


async def _merge_tts_segments(
    tts_segments: List[TTSSegmentResult],
    total_duration: float,
    work_dir: str,
) -> Optional[str]:
    """Merge TTS segments into a single audio track using concat with silence gaps.
    
    This approach is reliable for any number of segments because it processes
    files sequentially rather than creating N parallel audio streams.
    """
    if not tts_segments:
        return None

    output_path = os.path.join(work_dir, "tts_merged.wav")
    concat_list_path = os.path.join(work_dir, "concat_list.txt")

    # Collect valid segments sorted by start time
    valid_segs = [seg for seg in tts_segments if os.path.exists(seg.audio_path)]
    if not valid_segs:
        return None

    valid_segs.sort(key=lambda s: s.start)

    # First, normalize all TTS audio to same format (24kHz mono wav)
    normalized = []
    for i, seg in enumerate(valid_segs):
        norm_path = os.path.join(work_dir, f"norm_{i:04d}.wav")
        cmd = ["ffmpeg", "-y", "-i", seg.audio_path, "-ar", "24000", "-ac", "1", "-sample_fmt", "s16", norm_path]
        proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
        await proc.communicate()
        if os.path.exists(norm_path) and os.path.getsize(norm_path) > 100:
            normalized.append((seg, norm_path))
        else:
            normalized.append((seg, seg.audio_path))

    # Build concat list with silence gaps between segments
    file_list = []
    prev_end = 0.0

    for seg, norm_path in normalized:
        gap = seg.start - prev_end
        if gap > 0.02:
            # Generate a silence file for the gap
            sil_path = os.path.join(work_dir, f"sil_{len(file_list):04d}.wav")
            cmd = ["ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
                   "-t", f"{gap:.3f}", "-sample_fmt", "s16", sil_path]
            proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
            await proc.communicate()
            if os.path.exists(sil_path):
                file_list.append(sil_path)

        file_list.append(norm_path)
        # Use actual segment duration for next gap calculation
        seg_dur = await _get_audio_duration_fast(norm_path) or seg.duration
        prev_end = seg.start + seg_dur

    # Pad to total_duration if shorter
    if prev_end < total_duration - 0.1:
        tail_sil = os.path.join(work_dir, "sil_tail.wav")
        cmd = ["ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
               "-t", f"{total_duration - prev_end:.3f}", "-sample_fmt", "s16", tail_sil]
        proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
        await proc.communicate()
        if os.path.exists(tail_sil):
            file_list.append(tail_sil)

    if not file_list:
        return None

    # Write concat list
    with open(concat_list_path, "w", encoding="utf-8") as f:
        for fp in file_list:
            safe_path = fp.replace("\\", "/")
            f.write(f"file '{safe_path}'\n")

    # Concat all files
    cmd = ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", concat_list_path,
           "-ar", "24000", "-ac", "1", output_path]
    proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    await proc.communicate()

    if os.path.exists(output_path) and os.path.getsize(output_path) > 100:
        return output_path
    return None


async def _get_audio_duration_fast(fp: str) -> float:
    """Quick audio duration check."""
    proc = await asyncio.create_subprocess_exec(
        "ffprobe", "-v", "quiet", "-show_entries", "format=duration", "-of", "csv=p=0", fp,
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    out, _ = await proc.communicate()
    try:
        return float(out.decode().strip())
    except Exception:
        return 0.0


async def _get_video_info(video_path: str) -> dict:
    cmd = ["ffprobe", "-v", "quiet", "-print_format", "json", "-show_streams", "-show_format", video_path]
    proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    out, _ = await proc.communicate()
    data = json.loads(out.decode())
    result = {"width": 1920, "height": 1080, "duration": 0}
    for s in data.get("streams", []):
        if s.get("codec_type") == "video":
            result["width"] = int(s.get("width", 1920))
            result["height"] = int(s.get("height", 1080))
            break
    result["duration"] = float(data.get("format", {}).get("duration", 0))
    return result


def _resolve_codec(codec: str) -> str:
    if codec == "h265":
        return "libx265"
    if codec == "h264":
        return "libx264"
    return "libx264"  # Auto defaults to h264


def _auto_bitrate(width: int, height: int) -> str:
    pixels = width * height
    if pixels >= 3840 * 2160:
        return "15M"
    if pixels >= 1920 * 1080:
        return "8M"
    if pixels >= 1280 * 720:
        return "5M"
    return "3M"

def _calculate_dimensions(orig_w: int, orig_h: int, resolution: str, aspect_ratio: str) -> tuple[int, int]:
    """Calculate target width and height based on user settings."""
    target_w, target_h = orig_w, orig_h
    
    # Base height resolution parsing
    base_res = orig_h
    if resolution == "2160":
        base_res = 2160
    elif resolution == "1080":
        base_res = 1080
    elif resolution == "720":
        base_res = 720
    elif resolution == "480":
        base_res = 480
        
    # Apply aspect ratio
    if aspect_ratio == "16:9":
        target_h = base_res
        target_w = int((target_h * 16) / 9)
    elif aspect_ratio == "9:16":
        target_h = base_res
        target_w = int((target_h * 9) / 16)
    elif aspect_ratio == "1:1":
        target_h = base_res
        target_w = base_res
    else: # original aspect ratio
        target_h = base_res
        target_w = int((orig_w * base_res) / orig_h) if orig_h else orig_w

    # Ensure dimensions are even (required by some encoders like libx264)
    target_w = target_w if target_w % 2 == 0 else target_w + 1
    target_h = target_h if target_h % 2 == 0 else target_h + 1

    return target_w, target_h


async def generate_preview_frame(
    video_path: str,
    translated_segments: List[TranslatedSegment],
    subtitle_position: str = "bottom",
    subtitle_style: dict = None,
    resolution: str = "original",
    aspect_ratio: str = "original",
) -> str:
    """Extract a single frame with subtitles applied and return as data URI."""
    import base64
    
    info = await _get_video_info(video_path)
    width = info["width"]
    height = info["height"]
    
    target_width, target_height = _calculate_dimensions(width, height, resolution, aspect_ratio)
    
    # Generate ASS
    ass_content = generate_ass_subtitle(
        segments=translated_segments,
        video_width=target_width,
        video_height=target_height,
        position=subtitle_position,
        bilingual=False,
        style_config=subtitle_style,
    )
    
    import uuid
    temp_id = str(uuid.uuid4())[:8]
    work_dir = os.path.dirname(video_path)
    ass_path = os.path.join(work_dir, f"preview_{temp_id}.ass")
    img_path = os.path.join(work_dir, f"preview_{temp_id}.jpg")
    
    with open(ass_path, "w", encoding="utf-8") as f:
        f.write(ass_content)
        
    # Get a timestamp for preview (midpoint of first segment, or 0 if none)
    timestamp = 0.0
    if translated_segments and len(translated_segments) > 0:
        first_seg = translated_segments[0]
        timestamp = first_seg.start + (first_seg.end - first_seg.start) / 2
        
    try:
        cmd = ["ffmpeg", "-y", "-ss", str(timestamp), "-i", video_path, "-vframes", "1", "-q:v", "2"]
        
        filter_parts = []
        if target_width != width or target_height != height:
            scale_pad = f"scale={target_width}:{target_height}:force_original_aspect_ratio=decrease,pad={target_width}:{target_height}:(ow-iw)/2:(oh-ih)/2"
            filter_parts.append(scale_pad)
            
        ass_escaped = ass_path.replace("\\", "/").replace(":", "\\:")
        filter_parts.append(f"ass='{ass_escaped}'")
        
        vf = ",".join(filter_parts)
        cmd.extend(["-vf", vf, img_path])
        
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        await proc.communicate()
        
        if not os.path.exists(img_path):
            raise RuntimeError("FFmpeg failed to extract preview frame")
            
        with open(img_path, "rb") as f:
            b64_data = base64.b64encode(f.read()).decode('utf-8')
            
        return f"data:image/jpeg;base64,{b64_data}"
        
    finally:
        # Cleanup temp files
        if os.path.exists(ass_path):
            try: os.remove(ass_path)
            except: pass
        if os.path.exists(img_path):
            try: os.remove(img_path)
            except: pass
