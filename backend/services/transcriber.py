"""
Speech recognition service using faster-whisper.
Supports CUDA, CPU, and auto device selection.
"""
import asyncio
import os
from typing import Callable, Optional


async def transcribe_audio(
    video_path: str,
    model_size: str = "medium",
    language: str = "",
    device: str = "auto",
    compute_type: str = "auto",
    progress_callback: Optional[Callable] = None,
) -> dict:
    """
    Transcribe audio from video using faster-whisper.
    Returns dict with language and segments (with word-level timestamps).
    """
    # Lấy loop hiện tại của main thread
    loop = asyncio.get_running_loop()
    
    # Chạy trong thread pool để tránh block event loop chính
    return await loop.run_in_executor(
        None,
        lambda: _transcribe_sync(
            loop, video_path, model_size, language, device, compute_type, progress_callback
        ),
    )


def _transcribe_sync(
    loop: asyncio.AbstractEventLoop,
    video_path: str,
    model_size: str,
    language: str,
    device: str,
    compute_type: str,
    progress_callback: Optional[Callable],
) -> dict:
    """Synchronous transcription using faster-whisper."""
    from faster_whisper import WhisperModel

    # Resolve device
    actual_device = _resolve_device(device)
    actual_compute = _resolve_compute_type(compute_type, actual_device)

    def send_progress(p, m):
        if progress_callback:
            # Gọi callback một cách an toàn từ thread khác vào main loop
            loop.call_soon_threadsafe(progress_callback, p, m)

    send_progress(0.05, f"Loading Whisper model ({model_size}) on {actual_device}...")

    model = WhisperModel(
        model_size,
        device=actual_device,
        compute_type=actual_compute,
    )

    send_progress(0.15, "Transcribing audio...")

    # Transcribe
    transcribe_kwargs = {
        "beam_size": 5,
        "word_timestamps": True,
        "vad_filter": True,
        "vad_parameters": {"min_silence_duration_ms": 500},
    }

    if language and language != "auto":
        transcribe_kwargs["language"] = language

    segments_gen, info = model.transcribe(video_path, **transcribe_kwargs)

    detected_language = info.language
    total_duration = info.duration

    segments = []
    for i, segment in enumerate(segments_gen):
        words = []
        if segment.words:
            for w in segment.words:
                words.append({
                    "word": w.word.strip(),
                    "start": round(w.start, 3),
                    "end": round(w.end, 3),
                    "confidence": round(w.probability, 3),
                })

        segments.append({
            "id": i,
            "text": segment.text.strip(),
            "start": round(segment.start, 3),
            "end": round(segment.end, 3),
            "words": words,
        })

        # Progress based on time position
        if total_duration > 0:
            pct = min(segment.end / total_duration, 1.0)
            send_progress(0.15 + pct * 0.85, f"Transcribing: {int(pct * 100)}%")

    return {
        "language": detected_language,
        "segments": segments,
    }


def _resolve_device(device: str) -> str:
    """Resolve 'auto' device to the best available option."""
    if device != "auto":
        return device

    # Try CUDA first
    try:
        import torch
        if torch.cuda.is_available():
            return "cuda"
    except ImportError:
        pass

    return "cpu"


def _resolve_compute_type(compute_type: str, device: str) -> str:
    """Resolve 'auto' compute type based on device."""
    if compute_type != "auto":
        return compute_type

    if device == "cuda":
        return "float16"
    return "int8"
