# Phần mềm Video Translator & Lồng tiếng AI

[English Version in README.md](README.md)

Ứng dụng Desktop sử dụng Trí tuệ nhân tạo (AI) giúp bạn tự động bóc băng (Transcribe), dịch thuật (Translate), và lồng tiếng (Dubbing) cho video. Hỗ trợ các công cụ tiên tiến như **VieNeu-TTS** và **Piper**.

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
