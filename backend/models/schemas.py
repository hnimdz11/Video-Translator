"""
Pydantic schemas for API request/response models.
"""
from typing import Optional, List
from pydantic import BaseModel, Field


# --- Video ---

class VideoDownloadRequest(BaseModel):
    url: str
    format: str = "best"


class LocalVideoRequest(BaseModel):
    file_path: str


class VideoUploadResponse(BaseModel):
    video_id: str
    filename: str
    duration: float
    width: int
    height: int
    orientation: str  # "horizontal" or "vertical"
    thumbnail: Optional[str] = None


# --- Transcription ---

class TranscribeRequest(BaseModel):
    video_id: str
    language: str = ""  # Empty = auto detect
    model_size: str = "medium"


class WordSegment(BaseModel):
    word: str
    start: float
    end: float
    confidence: float = 0.0


class TranscriptSegment(BaseModel):
    id: int
    text: str
    start: float
    end: float
    words: List[WordSegment] = []


class TranscribeResponse(BaseModel):
    video_id: str
    language: str
    segments: List[TranscriptSegment]


# --- Translation ---

class TranslateRequest(BaseModel):
    video_id: str
    segments: List[TranscriptSegment]
    source_language: str
    target_language: str
    bilingual: bool = False
    provider: Optional[str] = None


class TranslatedSegment(BaseModel):
    id: int
    original_text: str
    translated_text: str
    start: float
    end: float


class TranslateResponse(BaseModel):
    video_id: str
    source_language: str
    target_language: str
    bilingual: bool
    segments: List[TranslatedSegment]


# --- TTS ---

class TTSRequest(BaseModel):
    video_id: str
    segments: List[TranslatedSegment]
    target_language: str
    voice: str = ""  # Empty = use default for language
    provider: Optional[str] = None
    gemini_model: Optional[str] = None
    rate: Optional[str] = None
    pitch: Optional[str] = None
    vieneu_turbo: bool = True
    vieneu_temperature: float = 0.4


class TTSSegmentResult(BaseModel):
    id: int
    audio_path: str
    duration: float
    original_duration: float  # Target duration from video
    start: float = 0.0       # Start time in the original video (seconds)


class TTSResponse(BaseModel):
    video_id: str
    segments: List[TTSSegmentResult]


# --- Compose ---

class ComposeRequest(BaseModel):
    video_id: str
    translated_segments: List[TranslatedSegment]
    tts_segments: List[TTSSegmentResult] = []
    subtitle_position: str = "bottom"
    bilingual: bool = False
    include_tts: bool = True
    tts_volume: float = 1.0       # 0.0 - 2.0, dubbed voice volume
    original_volume: float = 0.15  # 0.0 - 1.0, original audio volume when dubbing
    codec: str = "auto"
    bitrate: str = "auto"
    resolution: str = "original"
    aspect_ratio: str = "original"
    subtitle_style: Optional[dict] = None

class PreviewFrameRequest(BaseModel):
    video_id: str
    translated_segments: List[TranslatedSegment]
    subtitle_position: str = "bottom"
    subtitle_style: Optional[dict] = None
    resolution: str = "original"
    aspect_ratio: str = "original"

class PreviewFrameResponse(BaseModel):
    image_url: str


class DirectDubRequest(BaseModel):
    video_id: str
    text: str
    target_language: str = "vi"
    tts_volume: float = 1.0
    original_volume: float = 0.15
    provider: Optional[str] = None
    voice: str = ""
    gemini_model: Optional[str] = None
    rate: Optional[str] = None
    pitch: Optional[str] = None


class ComposeResponse(BaseModel):
    video_id: str
    output_path: str
    duration: float
    file_size: int


# --- Batch ---

class BatchJob(BaseModel):
    id: str
    url: Optional[str] = None
    file_path: Optional[str] = None
    source_language: str = ""
    target_language: str = "vi"
    status: str = "pending"  # pending, processing, done, error
    progress: float = 0.0
    error: Optional[str] = None
    output_path: Optional[str] = None


class BatchRequest(BaseModel):
    jobs: List[BatchJob]


# --- Progress ---

class ProgressUpdate(BaseModel):
    video_id: str
    stage: str  # download, transcribe, translate, tts, compose
    progress: float  # 0.0 - 1.0
    message: str = ""
    data: Optional[dict] = None


# --- Settings ---

class SettingsUpdateRequest(BaseModel):
    section: str  # app, llm, transcribe, tts, video, subtitle_style
    values: dict
