"""
Text-to-Speech service supporting edge-tts and Gemini TTS.
Prioritizes Vietnamese language support.
"""
import asyncio
import base64
import json as json_mod
import os
import struct
import wave
from typing import Callable, List, Optional

from models.schemas import TranslatedSegment, TTSSegmentResult

DEFAULT_VOICES = {
    "vi": "vi-VN-HoaiMyNeural",
    "vi-male": "vi-VN-NamMinhNeural",
    "en": "en-US-AndrewNeural",
    "en-female": "en-US-AvaNeural",
    "zh": "zh-CN-XiaoxiaoNeural",
    "ja": "ja-JP-NanamiNeural",
    "ko": "ko-KR-SunHiNeural",
    "fr": "fr-FR-DeniseNeural",
    "de": "de-DE-KatjaNeural",
    "es": "es-ES-ElviraNeural",
    "pt": "pt-BR-FranciscaNeural",
    "ru": "ru-RU-SvetlanaNeural",
    "th": "th-TH-PremwadeeNeural",
    "ar": "ar-SA-ZariyahNeural",
    "hi": "hi-IN-SwaraNeural",
}

# Gemini TTS available voices (30 HD voices)
GEMINI_VOICES = [
    "Zephyr", "Puck", "Charon", "Kore", "Fenrir",
    "Leda", "Orus", "Aoede", "Callirrhoe", "Autonoe",
    "Enceladus", "Iapetus", "Umbriel", "Algieba", "Despina",
    "Erinome", "Gacrux", "Achird", "Zubenelgenubi", "Sulafat",
    "Laomedeia", "Achernar", "Schedar", "Izar", "Sadachbia",
    "Vindemiatrix", "Sadaltager", "Nashira", "Polaris", "Rasalgethi",
]


_vieneu_instance = None


async def generate_tts_audio(
    segments: List[TranslatedSegment],
    target_language: str,
    voice: str,
    tts_config,
    output_dir: str,
    progress_callback: Optional[Callable] = None,
) -> List[TTSSegmentResult]:
    os.makedirs(output_dir, exist_ok=True)

    provider = tts_config.provider if tts_config else "edge-tts"

    if provider == "gemini-tts":
        return await _generate_gemini_tts(segments, target_language, voice, tts_config, output_dir, progress_callback)
    elif provider == "piper-tts":
        return await _generate_piper_tts(segments, target_language, voice, tts_config, output_dir, progress_callback)
    elif provider == "vieneu-tts":
        return await _generate_vieneu_tts(segments, target_language, voice, tts_config, output_dir, progress_callback)
    else:
        return await _generate_edge_tts(
            segments, target_language, voice, tts_config, output_dir, progress_callback
        )


# ──────────────────────────── Edge-TTS ────────────────────────────

async def _generate_edge_tts(
    segments: List[TranslatedSegment],
    target_language: str,
    voice: str,
    tts_config,
    output_dir: str,
    progress_callback: Optional[Callable],
) -> List[TTSSegmentResult]:
    import edge_tts

    if not voice:
        if tts_config and tts_config.voice_custom:
            voice = tts_config.voice_custom
        elif target_language in DEFAULT_VOICES:
            voice = DEFAULT_VOICES[target_language]
        else:
            voice = "en-US-AndrewNeural"

    rate = tts_config.rate if tts_config else "+0%"
    pitch = tts_config.pitch if tts_config else "+0Hz"
    volume = tts_config.volume if tts_config else "+0%"

    results = []
    total = len(segments)

    for i, segment in enumerate(segments):
        if progress_callback:
            await progress_callback(i / total, f"Generating speech: {i+1}/{total}")

        output_path = os.path.join(output_dir, f"tts_{segment.id:04d}.mp3")
        original_duration = segment.end - segment.start

        try:
            comm = edge_tts.Communicate(text=segment.translated_text, voice=voice, rate=rate, pitch=pitch, volume=volume)
            await comm.save(output_path)
            actual_duration = await _get_audio_duration(output_path)

            if actual_duration > original_duration * 1.2 and original_duration > 0:
                speed = min(actual_duration / original_duration, 1.5)
                adj_path = output_path + ".adj.mp3"
                await _adjust_speed_and_pitch(output_path, adj_path, speed)
                os.replace(adj_path, output_path)
                actual_duration = original_duration

            res = TTSSegmentResult(
                id=segment.id, audio_path=output_path,
                duration=actual_duration, original_duration=original_duration,
                start=segment.start,
            )
            results.append(res)
            
            if progress_callback:
                await progress_callback(
                    (i + 1) / total, 
                    f"Generating speech: {i+1}/{total}",
                    {"tts_segment": res.model_dump()}
                )
        except Exception:
            await _create_silence(output_path, original_duration)
            results.append(TTSSegmentResult(
                id=segment.id, audio_path=output_path,
                duration=original_duration, original_duration=original_duration,
                start=segment.start,
            ))

    if progress_callback:
        await progress_callback(1.0, "TTS complete!")
    return results


# ──────────────────────────── Gemini TTS ────────────────────────────

async def _generate_gemini_tts(
    segments: List[TranslatedSegment],
    target_language: str,
    voice: str,
    tts_config,
    output_dir: str,
    progress_callback: Optional[Callable],
) -> List[TTSSegmentResult]:
    """Generate TTS using Gemini TTS models via REST API."""
    import httpx

    # Get API key from LLM config (shared) or environment
    api_key = os.environ.get("GEMINI_API_KEY", "")
    if not api_key:
        try:
            from config import load_settings
            settings = load_settings()
            api_key = settings.llm.api_key
        except Exception:
            pass

    api_keys = [k.strip() for k in api_key.split(",") if k.strip()]
    if not api_keys:
        raise RuntimeError("Gemini API key not configured. Set it in Settings > LLM > API Key with Gemini provider.")

    model = tts_config.gemini_model if tts_config and getattr(tts_config, "gemini_model", None) else "gemini-3.1-flash-tts-preview"
    voice_name = voice if voice else (tts_config.gemini_voice if tts_config and getattr(tts_config, "gemini_voice", None) else "Kore")

    results = []
    total = len(segments)

    async with httpx.AsyncClient(timeout=60.0) as client:
        for i, segment in enumerate(segments):
            if i > 0:
                await asyncio.sleep(2.0)  # Delay between requests to avoid rate limit
                
            if progress_callback:
                await progress_callback(i / total, f"Gemini TTS: {i+1}/{total}")

            output_path = os.path.join(output_dir, f"tts_{segment.id:04d}.wav")
            original_duration = segment.end - segment.start

            try:
                payload = {
                    "contents": [{
                        "parts": [{"text": segment.translated_text}]
                    }],
                    "generationConfig": {
                        "response_modalities": ["AUDIO"],
                        "speech_config": {
                            "voiceConfig": {
                                "prebuiltVoiceConfig": {
                                    "voiceName": voice_name
                                }
                            }
                        }
                    }
                }

                # Add simple retry logic for rate limiting (429) and cycling keys
                max_retries = max(3, len(api_keys) * 2)
                for attempt in range(max_retries):
                    current_key = api_keys[attempt % len(api_keys)]
                    url = f"https://generativelanguage.googleapis.com/v1alpha/models/{model}:generateContent?key={current_key}"
                    
                    resp = await client.post(url, json=payload)
                    if resp.status_code == 429:
                        if attempt < max_retries - 1:
                            await asyncio.sleep(2 ** attempt + 1)
                            continue
                        else:
                            resp.raise_for_status()
                    else:
                        resp.raise_for_status()
                        break
                        
                data = resp.json()

                # Extract audio from response
                audio_data = None
                candidates = data.get("candidates", [])
                if candidates:
                    parts = candidates[0].get("content", {}).get("parts", [])
                    for part in parts:
                        if "inlineData" in part:
                            audio_data = base64.b64decode(part["inlineData"]["data"])
                            break

                if not audio_data:
                    raise RuntimeError("No audio in Gemini response")

                # Gemini returns raw PCM 16-bit 24kHz mono - wrap in WAV
                _write_pcm_as_wav(output_path, audio_data, sample_rate=24000)

                # Parse user rate and pitch overrides
                rate_str = tts_config.rate if tts_config and getattr(tts_config, "rate", None) else "+0%"
                pitch_str = tts_config.pitch if tts_config and getattr(tts_config, "pitch", None) else "+0Hz"
                
                user_speed = 1.0
                if rate_str.endswith("%"):
                    user_speed = 1.0 + float(rate_str.strip("%")) / 100.0
                
                user_pitch = 0.0
                if pitch_str.endswith("Hz"):
                    user_pitch = float(pitch_str.strip("Hz"))

                actual_duration = await _get_audio_duration(output_path)

                # Speed adjust if too long or if user requested explicit rate/pitch
                speed = 1.0
                if actual_duration > original_duration * 1.2 and original_duration > 0:
                    speed = min(actual_duration / original_duration, 1.5)
                
                # Combine system speed requirement with user speed requirement
                final_speed = speed * user_speed
                
                if final_speed != 1.0 or user_pitch != 0.0:
                    adj_path = output_path + ".adj.wav"
                    await _adjust_speed_and_pitch(output_path, adj_path, final_speed, user_pitch, 24000)
                    os.replace(adj_path, output_path)
                    actual_duration = await _get_audio_duration(output_path)

                res = TTSSegmentResult(
                    id=segment.id, audio_path=output_path,
                    duration=actual_duration, original_duration=original_duration,
                    start=segment.start,
                )
                results.append(res)
                
                if progress_callback:
                    await progress_callback(
                        (i + 1) / total, 
                        f"Gemini TTS: {i+1}/{total}",
                        {"tts_segment": res.model_dump()}
                    )

            except Exception as e:
                # Fallback to silence
                silence_path = output_path.replace(".wav", ".mp3")
                await _create_silence(silence_path, original_duration)
                results.append(TTSSegmentResult(
                    id=segment.id, audio_path=silence_path,
                    duration=original_duration, original_duration=original_duration,
                    start=segment.start,
                ))

    if progress_callback:
        await progress_callback(1.0, "Gemini TTS complete!")
    return results


# ──────────────────────────── Piper TTS ────────────────────────────

async def _download_piper_model(voice_name: str, models_dir: str):
    """Download Piper ONNX model and config from HuggingFace."""
    import httpx
    os.makedirs(models_dir, exist_ok=True)
    
    onnx_path = os.path.join(models_dir, f"{voice_name}.onnx")
    json_path = os.path.join(models_dir, f"{voice_name}.onnx.json")
    
    if os.path.exists(onnx_path) and os.path.exists(json_path):
        return onnx_path
        
    parts = voice_name.split("-")
    if len(parts) < 3:
        raise ValueError(f"Invalid Piper voice name format: {voice_name}")
        
    lang_code = parts[0]
    lang_family = lang_code.split("_")[0]
    dataset = parts[1]
    quality = parts[2]
    
    base_url = f"https://huggingface.co/rhasspy/piper-voices/resolve/main/{lang_family}/{lang_code}/{dataset}/{quality}"
    onnx_url = f"{base_url}/{voice_name}.onnx"
    json_url = f"{base_url}/{voice_name}.onnx.json"
    
    async with httpx.AsyncClient(timeout=120.0, follow_redirects=True) as client:
        # Download JSON
        json_resp = await client.get(json_url)
        json_resp.raise_for_status()
        with open(json_path, "wb") as f:
            f.write(json_resp.content)
            
        # Download ONNX (can be large)
        onnx_resp = await client.get(onnx_url)
        onnx_resp.raise_for_status()
        with open(onnx_path, "wb") as f:
            f.write(onnx_resp.content)
            
    return onnx_path

async def _generate_piper_tts(
    segments: List[TranslatedSegment],
    target_language: str,
    voice: str,
    tts_config,
    output_dir: str,
    progress_callback: Optional[Callable],
) -> List[TTSSegmentResult]:
    """Generate TTS using local Piper TTS module."""
    from config import CONFIG_DIR
    models_dir = os.path.join(CONFIG_DIR, "models", "piper")
    
    voice_name = voice if voice else "vi_VN-vais1000-medium"
    
    if progress_callback:
        await progress_callback(0.0, f"Checking Piper model: {voice_name}...")
        
    try:
        onnx_path = await _download_piper_model(voice_name, models_dir)
    except Exception as e:
        raise RuntimeError(f"Failed to download Piper model '{voice_name}': {str(e)}")

    results = []
    total = len(segments)

    for i, segment in enumerate(segments):
        if progress_callback:
            await progress_callback(i / total, f"Piper TTS: {i+1}/{total}")

        output_path = os.path.join(output_dir, f"tts_{segment.id:04d}.wav")
        original_duration = segment.end - segment.start
        
        try:
            text_to_synthesize = segment.translated_text.strip()
            if not text_to_synthesize:
                raise ValueError("Empty text")
                
            process = await asyncio.create_subprocess_exec(
                "python", "-m", "piper", "-m", onnx_path, "-f", output_path,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE
            )
            
            # Piper processes line-by-line, ensure newline
            stdout, stderr = await process.communicate(input=(text_to_synthesize + "\n").encode('utf-8'))
            
            if process.returncode != 0:
                print(f"Piper error: {stderr.decode()}")
                raise RuntimeError(f"Piper TTS failed: {stderr.decode()}")
                
            actual_duration = await _get_audio_duration(output_path)
            
            # Speed adjust if needed
            rate_str = tts_config.rate if tts_config and getattr(tts_config, "rate", None) else "+0%"
            pitch_str = tts_config.pitch if tts_config and getattr(tts_config, "pitch", None) else "+0Hz"
            
            user_speed = 1.0
            if rate_str.endswith("%"):
                user_speed = 1.0 + float(rate_str.strip("%")) / 100.0
            
            user_pitch = 0.0
            if pitch_str.endswith("Hz"):
                user_pitch = float(pitch_str.strip("Hz"))

            speed = 1.0
            if actual_duration > original_duration * 1.2 and original_duration > 0:
                speed = min(actual_duration / original_duration, 1.5)
            
            final_speed = speed * user_speed
            
            if final_speed != 1.0 or user_pitch != 0.0:
                adj_path = output_path + ".adj.wav"
                await _adjust_speed_and_pitch(output_path, adj_path, final_speed, user_pitch, 24000)
                os.replace(adj_path, output_path)
                actual_duration = await _get_audio_duration(output_path)
                
            res = TTSSegmentResult(
                id=segment.id, audio_path=output_path,
                duration=actual_duration, original_duration=original_duration,
                start=segment.start,
            )
            results.append(res)
            
            if progress_callback:
                await progress_callback(
                    (i + 1) / total, 
                    f"Piper TTS: {i+1}/{total}",
                    {"tts_segment": res.model_dump()}
                )
        except Exception as e:
            print(f"Failed Piper segment {segment.id}: {e}")
            await _create_silence(output_path, original_duration)
            results.append(TTSSegmentResult(
                id=segment.id, audio_path=output_path,
                duration=original_duration, original_duration=original_duration,
                start=segment.start,
            ))

    if progress_callback:
        await progress_callback(1.0, "Piper TTS complete!")
    return results


# ──────────────────────────── VieNeu-TTS ────────────────────────────

async def _generate_vieneu_tts(
    segments: List[TranslatedSegment],
    target_language: str,
    voice: str,
    tts_config,
    output_dir: str,
    progress_callback: Optional[Callable],
) -> List[TTSSegmentResult]:
    """Generate TTS using VieNeu-TTS."""
    global _vieneu_instance
    from vieneu import Vieneu
    import numpy as np
    import soundfile as sf

    use_turbo = getattr(tts_config, "vieneu_turbo", True)
    temp = getattr(tts_config, "vieneu_temperature", 0.4)
    
    if _vieneu_instance is None:
        if progress_callback:
            await progress_callback(0.0, "Loading VieNeu-TTS model (can take a minute)...")
        _vieneu_instance = Vieneu(turbo=use_turbo)
    
    # Update turbo mode if it changed (note: might require re-init if sdk doesn't support hot-swap)
    # For now assume the first init determines the mode.

    results = []
    total = len(segments)

    for i, segment in enumerate(segments):
        if progress_callback:
            await progress_callback(i / total, f"VieNeu TTS: {i+1}/{total}")

        output_path = os.path.join(output_dir, f"tts_{segment.id:04d}.wav")
        original_duration = segment.end - segment.start
        
        try:
            # Vieneu.infer returns a numpy array (audio)
            # Resolve preset voice explicitly for Vieneu
            voice_name = voice if voice else "Bích Ngọc (Nữ - Miền Bắc)"
            try:
                voice_data = _vieneu_instance.get_preset_voice(voice_name)
            except Exception as e:
                print(f"Warning: Could not get preset voice '{voice_name}', using default: {e}")
                voice_data = None
                
            audio = _vieneu_instance.infer(
                text=segment.translated_text,
                voice=voice_data,
                temperature=temp,
                show_progress=False
            )
            
            # Save audio
            sf.write(output_path, audio, _vieneu_instance.sample_rate)
            
            actual_duration = await _get_audio_duration(output_path)
            
            # Speed adjust if needed
            rate_str = tts_config.rate if tts_config and getattr(tts_config, "rate", None) else "+0%"
            pitch_str = tts_config.pitch if tts_config and getattr(tts_config, "pitch", None) else "+0Hz"
            
            user_speed = 1.0
            if rate_str.endswith("%"):
                user_speed = 1.0 + float(rate_str.strip("%")) / 100.0
            
            user_pitch = 0.0
            if pitch_str.endswith("Hz"):
                user_pitch = float(pitch_str.strip("Hz"))

            speed = 1.0
            if actual_duration > original_duration * 1.2 and original_duration > 0:
                speed = min(actual_duration / original_duration, 1.5)
            
            final_speed = speed * user_speed
            
            if final_speed != 1.0 or user_pitch != 0.0:
                adj_path = output_path + ".adj.wav"
                await _adjust_speed_and_pitch(output_path, adj_path, final_speed, user_pitch, _vieneu_instance.sample_rate)
                os.replace(adj_path, output_path)
                actual_duration = await _get_audio_duration(output_path)
                
            res = TTSSegmentResult(
                id=segment.id, audio_path=output_path,
                duration=actual_duration, original_duration=original_duration,
                start=segment.start,
            )
            results.append(res)
            
            if progress_callback:
                await progress_callback(
                    (i + 1) / total, 
                    f"VieNeu TTS: {i+1}/{total}",
                    {"tts_segment": res.model_dump()}
                )
        except Exception as e:
            print(f"Failed VieNeu segment {segment.id}: {e}")
            await _create_silence(output_path, original_duration)
            results.append(TTSSegmentResult(
                id=segment.id, audio_path=output_path,
                duration=original_duration, original_duration=original_duration,
                start=segment.start,
            ))

    if progress_callback:
        await progress_callback(1.0, "VieNeu TTS complete!")
    return results


def _write_pcm_as_wav(path: str, pcm_data: bytes, sample_rate: int = 24000, channels: int = 1, sample_width: int = 2):
    """Wrap raw PCM bytes in a WAV file."""
    with wave.open(path, "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(sample_width)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_data)


# ──────────────────────────── Utilities ────────────────────────────

async def _get_audio_duration(fp: str) -> float:
    proc = await asyncio.create_subprocess_exec(
        "ffprobe", "-v", "quiet", "-show_entries", "format=duration", "-of", "json", fp,
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    out, _ = await proc.communicate()
    try:
        return float(json_mod.loads(out.decode())["format"]["duration"])
    except Exception:
        return 0.0


async def _adjust_speed_and_pitch(inp: str, outp: str, speed: float, pitch: float = 0.0, sample_rate: int = 24000):
    # Clamp speed to a sensible range for speech (0.5x to 2.5x)
    # Beyond this, audio becomes completely unintelligible
    speed = max(0.5, min(speed, 2.5))
    filters = []
    
    r = speed
    if pitch != 0.0:
        # pitch is in "semitones" equivalent, -50 to 50
        # asetrate changes pitch and speed, then atempo compensates speed
        factor = 2 ** (pitch / 12.0)
        new_sr = int(sample_rate * factor)
        filters.append(f"asetrate={new_sr}")
        # Need to compensate for the speed change caused by asetrate
        r = speed / factor
        
    while r > 2.0:
        filters.append("atempo=2.0")
        r /= 2.0
    while r < 0.5:
        filters.append("atempo=0.5")
        r /= 0.5
    filters.append(f"atempo={r:.4f}")
    
    cmd = ["ffmpeg", "-y", "-i", inp, "-filter:a", ",".join(filters), "-vn", outp]
    proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    await proc.communicate()


async def _create_silence(outp: str, dur: float):
    cmd = ["ffmpeg", "-y", "-f", "lavfi", "-i", f"anullsrc=r=24000:cl=mono", "-t", str(max(dur, 0.1)), "-q:a", "9", outp]
    proc = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    await proc.communicate()


async def list_voices() -> dict:
    """List available voices for all providers."""
    result = {"gemini": [{"name": v, "display_name": v, "gender": "N/A", "locale": "multilingual"} for v in GEMINI_VOICES]}

    try:
        import edge_tts
        voices = await edge_tts.list_voices()
        grouped = {}
        for v in voices:
            lang = v["Locale"].split("-")[0]
            if lang not in grouped:
                grouped[lang] = []
            grouped[lang].append({"name": v["ShortName"], "display_name": v["FriendlyName"], "gender": v["Gender"], "locale": v["Locale"]})
        priority = ["vi", "en", "zh", "ja", "ko", "fr", "de", "es"]
        for l in priority:
            if l in grouped:
                result[l] = grouped.pop(l)
        result.update(grouped)
    except Exception:
        pass

    return result
