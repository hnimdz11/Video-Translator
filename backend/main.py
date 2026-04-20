"""
FastAPI application entry point.
Provides REST API + WebSocket for real-time progress updates.
"""
import asyncio
import json
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Dict, Set

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from config import load_settings, save_settings, AppSettings, TEMP_DIR, OUTPUT_DIR
from models.schemas import (
    VideoDownloadRequest, VideoUploadResponse, LocalVideoRequest,
    TranscribeRequest, TranscribeResponse,
    TranslateRequest, TranslateResponse,
    TTSRequest, TTSResponse,
    ComposeRequest, ComposeResponse,
    PreviewFrameRequest, PreviewFrameResponse,
    DirectDubRequest,
    BatchRequest, BatchJob,
    ProgressUpdate, SettingsUpdateRequest,
)


# --- WebSocket Manager ---

class ConnectionManager:
    """Manages WebSocket connections for real-time progress updates."""

    def __init__(self):
        self.active_connections: Set[WebSocket] = set()

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.add(websocket)

    def disconnect(self, websocket: WebSocket):
        self.active_connections.discard(websocket)

    async def broadcast(self, message: dict):
        dead = set()
        for conn in self.active_connections:
            try:
                await conn.send_json(message)
            except Exception:
                dead.add(conn)
        self.active_connections -= dead

    async def send_progress(self, video_id: str, stage: str, progress: float, message: str = "", data: dict = None):
        update = ProgressUpdate(
            video_id=video_id,
            stage=stage,
            progress=progress,
            message=message,
            data=data,
        )
        await self.broadcast(update.model_dump())


manager = ConnectionManager()

# --- App State ---

settings: AppSettings = load_settings()
video_registry: Dict[str, dict] = {}  # video_id -> metadata
batch_queue: list = []


# --- Lifespan ---

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup and shutdown events."""
    global settings
    settings = load_settings()
    TEMP_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    print(f"[VideoTranslator] Backend started. Temp: {TEMP_DIR}, Output: {OUTPUT_DIR}")
    yield
    # Cleanup temp files on shutdown (optional)
    print("[VideoTranslator] Backend shutting down.")


# --- App ---

app = FastAPI(
    title="Video Translator API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve temp and output files
app.mount("/temp", StaticFiles(directory=str(TEMP_DIR)), name="temp")
app.mount("/output", StaticFiles(directory=str(OUTPUT_DIR)), name="output")


# --- WebSocket ---

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            data = await websocket.receive_text()
            # Client can send ping/pong or commands
            if data == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        manager.disconnect(websocket)


# --- Health ---

@app.get("/api/health")
async def health():
    return {"status": "ok", "version": "1.0.0"}


# --- Settings ---

@app.get("/api/settings")
async def get_settings():
    return settings.model_dump()


@app.post("/api/settings")
async def update_settings(request: SettingsUpdateRequest):
    global settings
    current = settings.model_dump()
    if request.section not in current:
        raise HTTPException(400, f"Unknown section: {request.section}")
    current[request.section].update(request.values)
    settings = AppSettings(**current)
    save_settings(settings)
    return settings.model_dump()


# --- Video Download ---

@app.post("/api/video/download", response_model=VideoUploadResponse)
async def download_video(request: VideoDownloadRequest):
    from services.downloader import download_video_from_url
    video_id = str(uuid.uuid4())[:8]
    try:
        result = await download_video_from_url(
            url=request.url,
            output_dir=str(TEMP_DIR / video_id),
            progress_callback=lambda p, m: asyncio.ensure_future(
                manager.send_progress(video_id, "download", p, m)
            ),
        )
        result["video_id"] = video_id
        video_registry[video_id] = result
        return VideoUploadResponse(**result)
    except Exception as e:
        raise HTTPException(500, str(e))


# --- Video Upload ---

@app.post("/api/video/upload", response_model=VideoUploadResponse)
async def upload_video(file: UploadFile = File(...)):
    from services.downloader import process_local_video
    video_id = str(uuid.uuid4())[:8]
    video_dir = TEMP_DIR / video_id
    video_dir.mkdir(parents=True, exist_ok=True)

    file_path = video_dir / file.filename
    with open(file_path, "wb") as f:
        content = await file.read()
        f.write(content)

    try:
        result = await process_local_video(str(file_path))
        result["video_id"] = video_id
        video_registry[video_id] = result
        return VideoUploadResponse(**result)
    except Exception as e:
        raise HTTPException(500, str(e))


# --- Video Local Path ---

@app.post("/api/video/local", response_model=VideoUploadResponse)
async def process_local_file(request: LocalVideoRequest):
    from services.downloader import process_local_video
    import shutil
    
    file_path = Path(request.file_path)
    if not file_path.exists():
        raise HTTPException(400, f"File not found: {request.file_path}")
        
    video_id = str(uuid.uuid4())[:8]
    video_dir = TEMP_DIR / video_id
    video_dir.mkdir(parents=True, exist_ok=True)

    dest_path = video_dir / file_path.name
    try:
        shutil.copy2(file_path, dest_path)
        result = await process_local_video(str(dest_path))
        result["video_id"] = video_id
        video_registry[video_id] = result
        return VideoUploadResponse(**result)
    except Exception as e:
        raise HTTPException(500, str(e))


# --- Transcription ---

@app.post("/api/transcribe", response_model=TranscribeResponse)
async def transcribe_video(request: TranscribeRequest):
    from services.transcriber import transcribe_audio

    if request.video_id not in video_registry:
        raise HTTPException(404, "Video not found")

    video_info = video_registry[request.video_id]
    try:
        result = await transcribe_audio(
            video_path=video_info["file_path"],
            model_size=request.model_size or settings.transcribe.model_size,
            language=request.language or settings.transcribe.language,
            device=settings.transcribe.device,
            compute_type=settings.transcribe.compute_type,
            progress_callback=lambda p, m: asyncio.ensure_future(
                manager.send_progress(request.video_id, "transcribe", p, m)
            ),
        )
        return TranscribeResponse(
            video_id=request.video_id,
            language=result["language"],
            segments=result["segments"],
        )
    except Exception as e:
        raise HTTPException(500, str(e))


# --- Translation ---

@app.post("/api/translate", response_model=TranslateResponse)
async def translate_segments(request: TranslateRequest):
    from services.translator import translate_with_llm

    try:
        custom_config = settings.llm.model_copy()
        if request.provider:
            custom_config.provider = request.provider
            
        translated = await translate_with_llm(
            segments=request.segments,
            source_language=request.source_language,
            target_language=request.target_language,
            bilingual=request.bilingual,
            llm_config=custom_config,
            progress_callback=lambda p, m, d=None: asyncio.ensure_future(
                manager.send_progress(request.video_id, "translate", p, m, d)
            ),
        )
        return TranslateResponse(
            video_id=request.video_id,
            source_language=request.source_language,
            target_language=request.target_language,
            bilingual=request.bilingual,
            segments=translated,
        )
    except Exception as e:
        raise HTTPException(500, str(e))


# --- TTS ---

@app.post("/api/tts", response_model=TTSResponse)
async def generate_tts(request: TTSRequest):
    from services.tts_service import generate_tts_audio

    if request.video_id not in video_registry and request.video_id != "test_voice":
        raise HTTPException(404, "Video not found")

    try:
        custom_config = settings.tts.model_copy()
        if request.provider:
            custom_config.provider = request.provider
        if request.gemini_model:
            custom_config.gemini_model = request.gemini_model
        if getattr(request, 'rate', None):
            custom_config.rate = request.rate
        if getattr(request, 'pitch', None):
            custom_config.pitch = request.pitch
        
        # Add Vieneu specific params to config
        custom_config.vieneu_turbo = getattr(request, 'vieneu_turbo', True)
        custom_config.vieneu_temperature = getattr(request, 'vieneu_temperature', 0.4)

        results = await generate_tts_audio(
            segments=request.segments,
            target_language=request.target_language,
            voice=request.voice or "",
            tts_config=custom_config,
            output_dir=str(TEMP_DIR / request.video_id / "tts"),
            progress_callback=lambda p, m, d=None: asyncio.ensure_future(
                manager.send_progress(request.video_id, "tts", p, m, d)
            ),
        )
        return TTSResponse(video_id=request.video_id, segments=results)
    except Exception as e:
        raise HTTPException(500, str(e))


@app.get("/api/tts/preview")
async def preview_tts_audio(path: str):
    """Serve a TTS audio file for preview playback."""
    from fastapi.responses import FileResponse
    file_path = Path(path)
    if not file_path.exists():
        raise HTTPException(404, "Audio file not found")
    # Security: only serve files from our temp directory
    resolved_file = str(file_path.resolve()).lower()
    resolved_temp = str(TEMP_DIR.resolve()).lower()
    if not resolved_file.startswith(resolved_temp):
        raise HTTPException(403, "Access denied")
    media_type = "audio/mpeg" if str(file_path).endswith(".mp3") else "audio/wav"
    return FileResponse(str(file_path), media_type=media_type)


# --- Compose ---

@app.post("/api/compose", response_model=ComposeResponse)
async def compose_video(request: ComposeRequest):
    from services.video_composer import compose_final_video

    if request.video_id not in video_registry:
        raise HTTPException(404, "Video not found")

    video_info = video_registry[request.video_id]
    output_path = str(OUTPUT_DIR / f"{request.video_id}_translated.mp4")

    try:
        result = await compose_final_video(
            video_path=video_info["file_path"],
            translated_segments=request.translated_segments,
            tts_segments=request.tts_segments,
            output_path=output_path,
            subtitle_position=request.subtitle_position,
            bilingual=request.bilingual,
            include_tts=request.include_tts,
            tts_volume=request.tts_volume,
            original_volume=request.original_volume,
            codec=request.codec or settings.video.codec,
            bitrate=request.bitrate or settings.video.bitrate,
            resolution=request.resolution,
            aspect_ratio=request.aspect_ratio,
            subtitle_style=request.subtitle_style or settings.subtitle_style,
            video_config=settings.video,
            progress_callback=lambda p, m: asyncio.ensure_future(
                manager.send_progress(request.video_id, "compose", p, m)
            ),
        )
        return ComposeResponse(**result)
    except Exception as e:
        raise HTTPException(500, str(e))


# --- Direct Dub ---

@app.post("/api/direct-dub", response_model=ComposeResponse)
async def direct_dub(request: DirectDubRequest):
    """Generate TTS from pasted text and overlay onto video."""
    from services.tts_service import generate_tts_audio
    from services.video_composer import compose_final_video

    if request.video_id not in video_registry:
        raise HTTPException(404, "Video not found")

    video_info = video_registry[request.video_id]
    video_duration = video_info.get("duration", 0)
    output_path = str(OUTPUT_DIR / f"{request.video_id}_dubbed.mp4")

    try:
        # Split text into segments by lines
        lines = [l.strip() for l in request.text.strip().split("\n") if l.strip()]
        if not lines:
            raise ValueError("No text provided")

        # Distribute lines evenly across video duration
        seg_duration = video_duration / max(len(lines), 1)
        from models.schemas import TranslatedSegment
        fake_segments = []
        for i, line in enumerate(lines):
            fake_segments.append(TranslatedSegment(
                id=i,
                start=i * seg_duration,
                end=(i + 1) * seg_duration,
                original_text=line,
                translated_text=line,
            ))

        await manager.send_progress(request.video_id, "tts", 0.05, "Generating TTS...")

        custom_config = settings.tts.model_copy()
        if request.provider:
            custom_config.provider = request.provider
        if request.gemini_model:
            custom_config.gemini_model = request.gemini_model
        if getattr(request, 'rate', None):
            custom_config.rate = request.rate
        if getattr(request, 'pitch', None):
            custom_config.pitch = request.pitch

        # Generate TTS
        tts_results = await generate_tts_audio(
            segments=fake_segments,
            target_language=request.target_language,
            voice=request.voice or "",
            tts_config=custom_config,
            output_dir=str(TEMP_DIR / request.video_id / "tts"),
            progress_callback=lambda p, m: asyncio.ensure_future(
                manager.send_progress(request.video_id, "tts", p * 0.5, m)
            ),
        )

        await manager.send_progress(request.video_id, "compose", 0.5, "Composing video...")

        # Compose with TTS
        result = await compose_final_video(
            video_path=video_info["file_path"],
            translated_segments=fake_segments,
            tts_segments=tts_results,
            output_path=output_path,
            include_tts=True,
            tts_volume=request.tts_volume,
            original_volume=request.original_volume,
            progress_callback=lambda p, m: asyncio.ensure_future(
                manager.send_progress(request.video_id, "compose", 0.5 + p * 0.5, m)
            ),
        )

        await manager.send_progress(request.video_id, "compose", 1.0, "Done!")
        return ComposeResponse(**result)
    except Exception as e:
        raise HTTPException(500, str(e))


@app.post("/api/preview_frame", response_model=PreviewFrameResponse)
async def preview_frame(request: PreviewFrameRequest):
    from services.video_composer import generate_preview_frame
    
    if request.video_id not in video_registry:
        raise HTTPException(404, "Video not found")
        
    video_info = video_registry[request.video_id]
    
    try:
        image_data_uri = await generate_preview_frame(
            video_path=video_info["file_path"],
            translated_segments=request.translated_segments,
            subtitle_position=request.subtitle_position,
            subtitle_style=request.subtitle_style,
            resolution=request.resolution,
            aspect_ratio=request.aspect_ratio
        )
        return PreviewFrameResponse(image_url=image_data_uri)
    except Exception as e:
        raise HTTPException(500, str(e))


@app.get("/api/ollama/models")
async def get_ollama_models(base_url: str = "http://localhost:11434"):
    import httpx
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(f"{base_url.rstrip('/')}/api/tags")
            resp.raise_for_status()
            data = resp.json()
            return {"models": [m["name"] for m in data.get("models", [])]}
    except Exception as e:
        raise HTTPException(500, f"Ollama connection failed: {str(e)}")

@app.get("/api/piper/models")
async def get_piper_models():
    # Hardcoded popular Piper models, specifically including Vietnamese.
    # The piper-tts module will download the corresponding .onnx and .json from HuggingFace.
    return {"models": [
        {"value": "vi_VN-25hours_single-low", "label": "🇻🇳 Vietnamese (25hours - Low)"},
        {"value": "vi_VN-vais1000-medium", "label": "🇻🇳 Vietnamese (Vais1000 - Medium)"},
        {"value": "vi_VN-vivos-x_low", "label": "🇻🇳 Vietnamese (Vivos - X-Low)"},
        {"value": "en_US-lessac-medium", "label": "🇬🇧 English (Lessac - Medium)"},
        {"value": "en_US-libritts_r-medium", "label": "🇬🇧 English (Libritts - Medium)"},
        {"value": "zh_CN-huayan-medium", "label": "🇨🇳 Chinese (Huayan - Medium)"},
        {"value": "fr_FR-upmc-medium", "label": "🇫🇷 French (UPMC - Medium)"},
        {"value": "ja_JP-nanami-low", "label": "🇯🇵 Japanese (Nanami - Low)"},
        {"value": "de_DE-thorsten-medium", "label": "🇩🇪 German (Thorsten - Medium)"},
        {"value": "es_ES-carlfm-x_low", "label": "🇪🇸 Spanish (CarlFM - X-Low)"},
    ]}

@app.get("/api/vieneu/voices")
async def get_vieneu_voices():
    try:
        from vieneu import Vieneu
        # Using a temporary instance just to list voices, 
        # or we could use a global singleton.
        tts = Vieneu()
        voices = tts.list_preset_voices()
        return {"voices": [{"value": v[1], "label": v[0]} for v in voices]}
    except Exception as e:
        return {"voices": [
            {"value": "Bích Ngọc (Nữ - Miền Bắc)", "label": "Bích Ngọc (Nữ - Miền Bắc)"},
            {"value": "Phạm Tuyên (Nam - Miền Bắc)", "label": "Phạm Tuyên (Nam - Miền Bắc)"},
            {"value": "Thục Đoan (Nữ - Miền Nam)", "label": "Thục Đoan (Nữ - Miền Nam)"},
            {"value": "Xuân Vĩnh (Nam - Miền Nam)", "label": "Xuân Vĩnh (Nam - Miền Nam)"}
        ]}


# --- Batch ---

@app.post("/api/batch/start")
async def start_batch(request: BatchRequest):
    """Add jobs to batch queue and start processing."""
    for job in request.jobs:
        job.id = job.id or str(uuid.uuid4())[:8]
        job.status = "pending"
        batch_queue.append(job)
    # Process in background
    asyncio.create_task(_process_batch_queue())
    return {"queued": len(request.jobs), "total": len(batch_queue)}


@app.get("/api/batch/status")
async def get_batch_status():
    return {"jobs": [j.model_dump() for j in batch_queue]}


async def _process_batch_queue():
    """Process batch queue one by one."""
    for job in batch_queue:
        if job.status != "pending":
            continue
        job.status = "processing"
        job.progress = 0.0
        try:
            await manager.broadcast({"type": "batch_update", "job": job.model_dump()})

            # Step 1: Download
            if job.url:
                dl_req = VideoDownloadRequest(url=job.url)
                dl_resp = await download_video(dl_req)
                job_vid_id = dl_resp.video_id
            else:
                continue  # Skip if no URL and no file

            job.progress = 0.2
            await manager.broadcast({"type": "batch_update", "job": job.model_dump()})

            # Step 2: Transcribe
            tr_req = TranscribeRequest(video_id=job_vid_id, language=job.source_language)
            tr_resp = await transcribe_video(tr_req)

            job.progress = 0.4
            await manager.broadcast({"type": "batch_update", "job": job.model_dump()})

            # Step 3: Translate
            tl_req = TranslateRequest(
                video_id=job_vid_id,
                segments=tr_resp.segments,
                source_language=tr_resp.language,
                target_language=job.target_language,
                bilingual=settings.video.bilingual,
            )
            tl_resp = await translate_segments(tl_req)

            job.progress = 0.6
            await manager.broadcast({"type": "batch_update", "job": job.model_dump()})

            # Step 4: TTS
            tts_req = TTSRequest(
                video_id=job_vid_id,
                segments=tl_resp.segments,
                target_language=job.target_language,
            )
            tts_resp = await generate_tts(tts_req)

            job.progress = 0.8
            await manager.broadcast({"type": "batch_update", "job": job.model_dump()})

            # Step 5: Compose
            comp_req = ComposeRequest(
                video_id=job_vid_id,
                translated_segments=tl_resp.segments,
                tts_segments=tts_resp.segments,
            )
            comp_resp = await compose_video(comp_req)

            job.status = "done"
            job.output_path = comp_resp.output_path
            job.progress = 1.0

        except Exception as e:
            job.status = "error"
            job.error = str(e)

        await manager.broadcast({"type": "batch_update", "job": job.model_dump()})


# --- Available voices / languages ---

@app.get("/api/tts/voices")
async def list_tts_voices():
    """List available TTS voices."""
    from services.tts_service import list_voices
    return await list_voices()


@app.get("/api/languages")
async def list_languages():
    """List supported languages for transcription and translation."""
    return {
        "transcribe": [
            {"code": "auto", "name": "Auto Detect"},
            {"code": "en", "name": "English"},
            {"code": "vi", "name": "Vietnamese / Tiếng Việt"},
            {"code": "zh", "name": "Chinese / 中文"},
            {"code": "ja", "name": "Japanese / 日本語"},
            {"code": "ko", "name": "Korean / 한국어"},
            {"code": "fr", "name": "French / Français"},
            {"code": "de", "name": "German / Deutsch"},
            {"code": "es", "name": "Spanish / Español"},
            {"code": "pt", "name": "Portuguese / Português"},
            {"code": "ru", "name": "Russian / Русский"},
            {"code": "th", "name": "Thai / ไทย"},
            {"code": "ar", "name": "Arabic / العربية"},
            {"code": "hi", "name": "Hindi / हिन्दी"},
        ],
        "translate": [
            {"code": "en", "name": "English"},
            {"code": "vi", "name": "Vietnamese / Tiếng Việt"},
            {"code": "zh", "name": "Chinese / 中文"},
            {"code": "ja", "name": "Japanese / 日本語"},
            {"code": "ko", "name": "Korean / 한국어"},
            {"code": "fr", "name": "French / Français"},
            {"code": "de", "name": "German / Deutsch"},
            {"code": "es", "name": "Spanish / Español"},
            {"code": "pt", "name": "Portuguese / Português"},
            {"code": "ru", "name": "Russian / Русский"},
            {"code": "th", "name": "Thai / ไทย"},
            {"code": "ar", "name": "Arabic / العربية"},
            {"code": "hi", "name": "Hindi / हिन्दी"},
        ],
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8765)
