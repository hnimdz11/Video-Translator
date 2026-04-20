"""
Video downloader service using yt-dlp and local file processing.
"""
import asyncio
import json
import os
import subprocess
from pathlib import Path
from typing import Callable, Optional


async def download_video_from_url(
    url: str,
    output_dir: str,
    progress_callback: Optional[Callable] = None,
) -> dict:
    """
    Download video from URL using yt-dlp.
    Returns dict with file_path, filename, duration, width, height, orientation.
    """
    os.makedirs(output_dir, exist_ok=True)
    output_template = os.path.join(output_dir, "%(title).50s.%(ext)s")

    # First, get video info
    info_cmd = [
        "yt-dlp",
        "--dump-json",
        "--no-download",
        url,
    ]

    if progress_callback:
        await progress_callback(0.05, "Fetching video info...")

    proc = await asyncio.create_subprocess_exec(
        *info_cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stdout, stderr = await proc.communicate()

    if proc.returncode != 0:
        raise RuntimeError(f"yt-dlp info failed: {stderr.decode('utf-8', errors='replace')}")

    info = json.loads(stdout.decode('utf-8', errors='replace'))
    width = info.get("width", 1920) or 1920
    height = info.get("height", 1080) or 1080
    duration = info.get("duration", 0) or 0

    if progress_callback:
        await progress_callback(0.1, "Starting download...")

    # Download video
    download_cmd = [
        "yt-dlp",
        "-f", "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best",
        "--merge-output-format", "mp4",
        "-o", output_template,
        "--newline",  # For progress parsing
        url,
    ]

    proc = await asyncio.create_subprocess_exec(
        *download_cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )

    # Parse progress from yt-dlp output
    while True:
        line = await proc.stdout.readline()
        if not line:
            break
        line_str = line.decode('utf-8', errors='replace').strip()
        if "[download]" in line_str and "%" in line_str:
            try:
                pct_str = line_str.split("%")[0].split()[-1]
                pct = float(pct_str) / 100.0
                if progress_callback:
                    await progress_callback(0.1 + pct * 0.8, f"Downloading: {pct_str}%")
            except (ValueError, IndexError):
                pass

    await proc.wait()

    if proc.returncode != 0:
        raise RuntimeError("yt-dlp download failed")

    # Find the downloaded file
    downloaded_files = list(Path(output_dir).glob("*.mp4"))
    if not downloaded_files:
        downloaded_files = list(Path(output_dir).glob("*.*"))
    if not downloaded_files:
        raise RuntimeError("No file was downloaded")

    file_path = str(downloaded_files[0])

    # Get accurate info from ffprobe
    probe_result = await _ffprobe(file_path)
    if probe_result:
        width = probe_result.get("width", width)
        height = probe_result.get("height", height)
        duration = probe_result.get("duration", duration)

    orientation = "vertical" if height > width else "horizontal"

    if progress_callback:
        await progress_callback(1.0, "Download complete!")

    return {
        "file_path": file_path,
        "filename": os.path.basename(file_path),
        "duration": duration,
        "width": width,
        "height": height,
        "orientation": orientation,
    }


async def process_local_video(file_path: str) -> dict:
    """
    Process a locally uploaded video file.
    Returns dict with file_path, filename, duration, width, height, orientation.
    """
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"File not found: {file_path}")

    probe_result = await _ffprobe(file_path)
    width = probe_result.get("width", 1920)
    height = probe_result.get("height", 1080)
    duration = probe_result.get("duration", 0)
    orientation = "vertical" if height > width else "horizontal"

    return {
        "file_path": file_path,
        "filename": os.path.basename(file_path),
        "duration": duration,
        "width": width,
        "height": height,
        "orientation": orientation,
    }


async def _ffprobe(file_path: str) -> dict:
    """Get video metadata using ffprobe."""
    cmd = [
        "ffprobe",
        "-v", "quiet",
        "-print_format", "json",
        "-show_streams",
        "-show_format",
        file_path,
    ]
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, _ = await proc.communicate()
        data = json.loads(stdout.decode())

        result = {}
        # Find video stream
        for stream in data.get("streams", []):
            if stream.get("codec_type") == "video":
                result["width"] = int(stream.get("width", 0))
                result["height"] = int(stream.get("height", 0))
                # Check for rotation
                rotation = int(stream.get("tags", {}).get("rotate", 0))
                if rotation in (90, 270):
                    result["width"], result["height"] = result["height"], result["width"]
                break

        # Duration from format
        fmt = data.get("format", {})
        result["duration"] = float(fmt.get("duration", 0))

        return result
    except Exception:
        return {"width": 1920, "height": 1080, "duration": 0}
