"""
Configuration management with JSON persistence.
All settings are loaded from/saved to config.json.
"""
import json
import os
from pathlib import Path
from typing import Optional, Literal

from pydantic import BaseModel, Field


CONFIG_DIR = Path(__file__).parent.parent
CONFIG_FILE = CONFIG_DIR / "config.json"
TEMP_DIR = CONFIG_DIR / "temp"
OUTPUT_DIR = CONFIG_DIR / "output"


class AppConfig(BaseModel):
    language: Literal["en", "vi"] = "en"
    theme: Literal["light", "dark"] = "dark"
    output_dir: str = str(OUTPUT_DIR)
    temp_dir: str = str(TEMP_DIR)


class LLMConfig(BaseModel):
    provider: Literal["openai", "gemini", "ollama", "google-free"] = "openai"
    api_key: str = ""
    model: str = "gpt-4o-mini"
    base_url: str = ""  # For Ollama or custom endpoints
    temperature: float = 0.3
    max_tokens: int = 4096


class TranscribeConfig(BaseModel):
    model_size: Literal["tiny", "base", "small", "medium", "large-v3"] = "medium"
    device: Literal["auto", "cuda", "cpu"] = "auto"
    compute_type: Literal["auto", "float16", "int8", "float32"] = "auto"
    language: str = ""  # Empty = auto detect
    beam_size: int = 5
    vad_filter: bool = True


class TTSConfig(BaseModel):
    provider: Literal["edge-tts", "gemini-tts", "piper-tts", "vieneu-tts"] = "edge-tts"
    voice_vi: str = "vi-VN-HoaiMyNeural"
    voice_en: str = "en-US-AndrewNeural"
    voice_custom: str = ""
    rate: str = "+0%"
    pitch: str = "+0Hz"
    volume: str = "+0%"
    # Gemini TTS settings
    gemini_model: str = "gemini-2.5-flash-preview-tts"
    gemini_voice: str = "Kore"
    # VieNeu TTS settings
    vieneu_turbo: bool = True
    vieneu_temperature: float = 0.4


class VideoConfig(BaseModel):
    codec: Literal["auto", "h264", "h265"] = "auto"
    bitrate: str = "auto"  # "auto" or e.g. "5M"
    subtitle_position: Literal["top", "bottom"] = "bottom"
    subtitle_font: str = "Arial"
    subtitle_font_size: int = 24
    subtitle_color: str = "#FFFFFF"
    subtitle_bg_color: str = "#80000000"  # Semi-transparent black
    subtitle_outline_color: str = "#000000"
    subtitle_outline_width: int = 2
    bilingual: bool = False
    auto_orientation: bool = True


class SubtitleStyleConfig(BaseModel):
    font_name: str = "Arial"
    font_size: int = 24
    primary_color: str = "#FFFFFF"
    secondary_color: str = "#FFFF00"
    outline_color: str = "#000000"
    back_color: str = "#80000000"
    outline_width: int = 2
    shadow_depth: int = 1
    bold: bool = False
    italic: bool = False
    alignment: int = 2  # 2=bottom-center, 8=top-center


class AppSettings(BaseModel):
    app: AppConfig = AppConfig()
    llm: LLMConfig = LLMConfig()
    transcribe: TranscribeConfig = TranscribeConfig()
    tts: TTSConfig = TTSConfig()
    video: VideoConfig = VideoConfig()
    subtitle_style: SubtitleStyleConfig = SubtitleStyleConfig()


def load_settings() -> AppSettings:
    """Load settings from config.json, create defaults if not exists."""
    if CONFIG_FILE.exists():
        try:
            with open(CONFIG_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
            return AppSettings(**data)
        except Exception:
            pass
    settings = AppSettings()
    save_settings(settings)
    return settings


def save_settings(settings: AppSettings) -> None:
    """Save settings to config.json."""
    CONFIG_FILE.parent.mkdir(parents=True, exist_ok=True)
    with open(CONFIG_FILE, "w", encoding="utf-8") as f:
        json.dump(settings.model_dump(), f, indent=2, ensure_ascii=False)


# Ensure directories exist
TEMP_DIR.mkdir(parents=True, exist_ok=True)
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
