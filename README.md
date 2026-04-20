# Video Translator & Dubbing App | Phần mềm Dịch thuật & Lồng tiếng AI

[Vietnamese Version Below](#tiếng-việt)

An all-in-one AI-powered desktop application to transcribe, translate, and dub videos. Supports advanced local TTS like **VieNeu-TTS** and **Piper**.

---

## 🚀 Download & Install (For General Users)

If you just want to use the app without touching any code, download the latest version from the **[Releases](https://github.com/your-repo/releases)** page:

*   **Setup Installer (.exe)**: Recommended for most Windows users.
*   **Portable Version (.exe)**: Run directly without installation.

> [!IMPORTANT]
> **Dependencies for Packaged App:**
> Even the packaged app requires **Python 3.10+** and **FFmpeg** installed on your system.
> 1. Install [Python](https://www.python.org/) and add it to PATH.
> 2. Install [FFmpeg](https://ffmpeg.org/) and add it to PATH.
> 3. For **VieNeu-TTS**, you must install [eSpeak-NG](https://github.com/espeak-ng/espeak-ng/releases).

---

## ✨ Features

- 🎙️ **Transcription**: High-accuracy speech-to-text using OpenAI Whisper.
- 🌐 **Translation**: Context-aware translation via Gemini, OpenAI, Ollama, or Free Google Translate.
- 🗣️ **Dubbing (TTS)**: 
    - **VieNeu-TTS**: Most natural Vietnamese AI voice (supports Turbo GGUF).
    - **Piper TTS**: Ultra-fast, offline local TTS.
    - **Edge TTS**: High-quality Microsoft voices.
    - **Gemini TTS**: Premium multilingual voices.
- 🎬 **Composition**: Merges subtitles and audio tracks using FFmpeg.
- ⚙️ **Smart Quota**: Auto-cycles multiple Gemini API keys.

---

## 🛠️ Developer Setup

### 1. Backend (Python)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate | Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
# Install VieNeu-TTS (optimized for Windows CPU)
pip install vieneu --extra-index-url https://pnnbao97.github.io/llama-cpp-python-v0.3.16/cpu/
```

### 2. Frontend (Electron)
```bash
cd electron
npm install
npm run dev # Run development mode
npm run build # Package app to /release folder
```

---

# Tiếng Việt

Phần mềm xử lý video tất cả-trong-một: tự động bóc băng, dịch thuật và lồng tiếng AI. Hỗ trợ các công cụ lồng tiếng chất lượng cao như **VieNeu-TTS** và **Piper**.

---

## 🚀 Tải về & Cài đặt (Cho người dùng phổ thông)

Bạn có thể tải bản cài đặt sẵn tại trang **[Releases](https://github.com/your-repo/releases)**:

*   **Bản Setup (.exe)**: Khuyên dùng cho Windows, có trình cài đặt tự động.
*   **Bản Portable (.exe)**: Chạy ngay không cần cài đặt.

> [!IMPORTANT]
> **Yêu cầu bắt buộc để chạy App:**
> Dù là bản đã đóng gói, máy bạn vẫn cần:
> 1. Cài đặt [Python 3.10+](https://www.python.org/) (Tích chọn "Add to PATH").
> 2. Cài đặt [FFmpeg](https://ffmpeg.org/) (Thêm vào biến môi trường PATH).
> 3. Để dùng **VieNeu-TTS**, cần cài thêm [eSpeak-NG](https://github.com/espeak-ng/espeak-ng/releases).

---

## ✨ Tính năng nổi bật

- 🎙️ **Bóc băng**: Chuyển giọng nói thành văn bản bằng Whisper.
- 🌐 **Dịch thuật**: Dịch phụ đề thông minh qua Gemini, OpenAI, Ollama hoặc Google Translate Miễn phí.
- 🗣️ **Lồng tiếng (TTS)**: 
    - **VieNeu-TTS**: Giọng đọc tiếng Việt tự nhiên nhất (hỗ trợ Turbo GGUF).
    - **Piper TTS**: Tốc độ cực nhanh, hoạt động hoàn toàn offline.
    - **Edge TTS**: Giọng đọc Microsoft chất lượng cao.
    - **Gemini TTS**: Giọng đọc đa ngôn ngữ cao cấp.
- 🎬 **Ghép Video**: Tự động ghép âm thanh và phụ đề bằng FFmpeg.
- ⚙️ **Quản lý Key**: Tự động xoay vòng nhiều API Key Gemini để tránh giới hạn.

---

## 🛠️ Cài đặt cho Lập trình viên

### 1. Cài đặt Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
pip install -r requirements.txt
# Cài đặt VieNeu-TTS (bản CPU cho Windows)
pip install vieneu --extra-index-url https://pnnbao97.github.io/llama-cpp-python-v0.3.16/cpu/
```

### 2. Cài đặt Frontend
```bash
cd electron
npm install
npm run dev # Chạy chế độ phát triển
npm run build # Đóng gói ứng dụng vào thư mục /release
```

---
## 📝 License
MIT
