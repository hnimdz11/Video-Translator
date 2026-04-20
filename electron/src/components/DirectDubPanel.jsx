import React, { useState, useEffect, useRef } from 'react';
import { apiGet, apiPost } from '../utils/api';

const GEMINI_VOICES = [
  'Puck', 'Charon', 'Kore', 'Fenrir', 'Aoede'
];

export default function DirectDubPanel({ t, progress }) {
  const [videoInfo, setVideoInfo] = useState(null);
  const [text, setText] = useState('');
  const [ttsVolume, setTtsVolume] = useState(1.0);
  const [originalVolume, setOriginalVolume] = useState(0.15);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [outputPath, setOutputPath] = useState('');
  const [ttsProvider, setTtsProvider] = useState('edge-tts');
  const [geminiModel, setGeminiModel] = useState('gemini-3.1-flash-tts-preview');
  const [geminiVoice, setGeminiVoice] = useState('Kore');
  const [edgeVoice, setEdgeVoice] = useState('vi-VN-HoaiMyNeural');
  const [targetLang, setTargetLang] = useState('vi');
  const [testingVoice, setTestingVoice] = useState(false);
  const [rate, setRate] = useState(1.0);
  const [pitch, setPitch] = useState(0);
  const audioRef = useRef(new Audio());

  const handleSelectFile = async () => {
    if (window.electronAPI) {
      const path = await window.electronAPI.selectFile();
      if (path) {
        try {
          const info = await apiPost('/api/video/local', { file_path: path });
          setVideoInfo(info);
        } catch (e) { setError(e.message); }
      }
    }
  };

  const handleGenerate = async () => {
    if (!videoInfo || !text.trim()) return;
    setLoading(true); setError(''); setOutputPath('');
    try {
      const res = await apiPost('/api/direct-dub', {
        video_id: videoInfo.video_id,
        text: text.trim(),
        target_language: targetLang,
        tts_volume: ttsVolume,
        original_volume: originalVolume,
        provider: ttsProvider,
        voice: ttsProvider === 'gemini-tts' ? geminiVoice : edgeVoice,
        gemini_model: ttsProvider === 'gemini-tts' ? geminiModel : null,
        rate: rate === 1.0 ? "+0%" : `${rate > 1 ? '+' : ''}${Math.round((rate - 1) * 100)}%`,
        pitch: pitch === 0 ? "+0Hz" : `${pitch > 0 ? '+' : ''}${pitch}Hz`,
      });
      setOutputPath(res.output_path);
    } catch (e) { setError(e.message); }
    setLoading(false);
  };

  const handleTestVoice = async () => {
    if (!text.trim() && !videoInfo) return;
    setTestingVoice(true);
    try {
      // Create a temporary single segment for testing
      const sampleText = text.trim().substring(0, 100) || "Hello, this is a test of the text to speech system.";
      const res = await apiPost('/api/tts', {
        video_id: videoInfo?.video_id || 'test_voice',
        segments: [{ id: 999, start: 0, end: 5, original_text: sampleText, translated_text: sampleText }],
        target_language: targetLang,
        provider: ttsProvider,
        voice: ttsProvider === 'gemini-tts' ? geminiVoice : edgeVoice,
        gemini_model: ttsProvider === 'gemini-tts' ? geminiModel : null,
        rate: rate === 1.0 ? "+0%" : `${rate > 1 ? '+' : ''}${Math.round((rate - 1) * 100)}%`,
        pitch: pitch === 0 ? "+0Hz" : `${pitch > 0 ? '+' : ''}${pitch}Hz`,
      });
      if (res.segments && res.segments.length > 0) {
        const audio = audioRef.current;
        audio.src = `${API_BASE}/api/tts/preview?path=${encodeURIComponent(res.segments[0].audio_path)}`;
        audio.play().catch(e => console.error(e));
      }
    } catch (e) {
      setError(e.message);
    }
    setTestingVoice(false);
  };

  const isActive = progress.stage && progress.progress > 0 && progress.progress < 1;

  return (
    <div style={{ maxWidth: 800, margin: '0 auto' }}>
      <h2 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>{t('direct_dub.title')}</h2>
      <p style={{ color: 'var(--text-muted)', fontSize: 14, marginBottom: 24 }}>{t('direct_dub.desc')}</p>

      {/* Step 1: Select video */}
      <div className="card" style={{ marginBottom: 20 }}>
        <label className="input-label" style={{ marginBottom: 8 }}>{t('direct_dub.select_video')}</label>
        {!videoInfo ? (
          <div style={{ display: 'flex', gap: 12 }}>
            <button className="btn btn-secondary" onClick={handleSelectFile}>{t('input.upload_btn')}</button>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, background: 'var(--bg-input)', borderRadius: 'var(--radius-md)' }}>
            <span style={{ color: 'var(--success)', fontSize: 18 }}>✓</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{videoInfo.filename}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{videoInfo.width}×{videoInfo.height} • {videoInfo.orientation}</div>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => setVideoInfo(null)}>✕</button>
          </div>
        )}
      </div>

      {/* Step 2: Paste text */}
      <div className="card" style={{ marginBottom: 20 }}>
        <label className="input-label" style={{ marginBottom: 8 }}>{t('direct_dub.paste_text')}</label>
        <textarea
          className="input"
          style={{ minHeight: 160, fontFamily: 'inherit', lineHeight: 1.6, resize: 'vertical' }}
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder={t('direct_dub.text_placeholder')}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
          <span>{text.length} {t('direct_dub.chars')}</span>
          <span>{text.split(/\n+/).filter(Boolean).length} {t('direct_dub.lines')}</span>
        </div>
      </div>

      {/* Step 3: TTS & Volume settings */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
          <div className="input-group">
            <label className="input-label">{t('direct_dub.language')}</label>
            <select className="input" value={targetLang} onChange={e => setTargetLang(e.target.value)}>
              <option value="vi">🇻🇳 Tiếng Việt</option>
              <option value="en">🇬🇧 English</option>
              <option value="zh">🇨🇳 中文</option>
              <option value="ja">🇯🇵 日本語</option>
              <option value="ko">🇰🇷 한국어</option>
              <option value="fr">🇫🇷 Français</option>
              <option value="de">🇩🇪 Deutsch</option>
              <option value="es">🇪🇸 Español</option>
            </select>
          </div>
          <div className="input-group">
            <label className="input-label">{t('settings.provider')}</label>
            <select className="input" value={ttsProvider} onChange={e => setTtsProvider(e.target.value)}>
              <option value="edge-tts">Edge TTS (Free)</option>
              <option value="gemini-tts">Gemini AI TTS</option>
            </select>
          </div>
        </div>

        {ttsProvider === 'gemini-tts' ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
            <div className="input-group">
              <label className="input-label">{t('settings.model')} (Gemini)</label>
              <select className="input" value={geminiModel} onChange={e => setGeminiModel(e.target.value)}>
                <option value="gemini-3.1-flash-tts-preview">Gemini 3.1 Flash TTS (Preview)</option>
                <option value="gemini-2.5-flash-preview-tts">Gemini 2.5 Flash TTS</option>
              </select>
            </div>
            <div className="input-group">
              <label className="input-label">{t('settings.voice')} (Gemini)</label>
              <select className="input" value={geminiVoice} onChange={e => setGeminiVoice(e.target.value)}>
                {GEMINI_VOICES.map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
          </div>
        ) : (
          <div className="input-group" style={{ marginBottom: 16 }}>
            <label className="input-label">{t('settings.voice')} (Edge TTS)</label>
            <select className="input" value={edgeVoice} onChange={e => setEdgeVoice(e.target.value)}>
              <option value="vi-VN-HoaiMyNeural">HoaiMy (VN Female)</option>
              <option value="vi-VN-NamMinhNeural">NamMinh (VN Male)</option>
              <option value="en-US-AndrewMultilingualNeural">Andrew (Multilingual Male)</option>
              <option value="en-US-BrianMultilingualNeural">Brian (Multilingual Male)</option>
              <option value="en-US-AvaMultilingualNeural">Ava (Multilingual Female)</option>
              <option value="en-US-ChristopherNeural">Christopher (EN Male)</option>
              <option value="en-US-EmmaNeural">Emma (EN Female)</option>
            </select>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
          <div className="input-group">
            <label className="input-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{t('generate.tts_volume')}</span>
              <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{Math.round(ttsVolume * 100)}%</span>
            </label>
            <input type="range" min="0" max="200" step="5" value={ttsVolume * 100}
              onChange={e => setTtsVolume(parseInt(e.target.value) / 100)}
              style={{ width: '100%', accentColor: 'var(--accent)' }} />
          </div>
          <div className="input-group">
            <label className="input-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{t('generate.original_volume')}</span>
              <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{Math.round(originalVolume * 100)}%</span>
            </label>
            <input type="range" min="0" max="100" step="5" value={originalVolume * 100}
              onChange={e => setOriginalVolume(parseInt(e.target.value) / 100)}
              style={{ width: '100%', accentColor: 'var(--accent)' }} />
          </div>
          <div className="input-group">
            <label className="input-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Tốc độ đọc (Rate)</span>
              <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{rate.toFixed(2)}x</span>
            </label>
            <input type="range" min="0.5" max="2.0" step="0.1" value={rate}
              onChange={e => setRate(parseFloat(e.target.value))}
              style={{ width: '100%', accentColor: 'var(--accent)' }} />
          </div>
          <div className="input-group">
            <label className="input-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Độ cao giọng (Pitch)</span>
              <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{pitch > 0 ? '+' : ''}{pitch}Hz</span>
            </label>
            <input type="range" min="-50" max="50" step="5" value={pitch}
              onChange={e => setPitch(parseInt(e.target.value))}
              style={{ width: '100%', accentColor: 'var(--accent)' }} />
          </div>
        </div>
      </div>

      {/* Generate & Test buttons */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: 16, marginBottom: 20 }}>
        <button className="btn btn-secondary" style={{ padding: '14px 24px', fontSize: 16 }}
          onClick={handleTestVoice} disabled={testingVoice || (!text.trim() && !videoInfo)}>
          {testingVoice ? '...' : t('tts_step.generate_btn')} (Test)
        </button>
        <button className="btn btn-primary" style={{ padding: '14px 48px', fontSize: 16 }}
          onClick={handleGenerate} disabled={loading || !videoInfo || !text.trim()}>
          {loading ? t('generate.generating') : t('direct_dub.generate_btn')}
        </button>
      </div>

      {/* Progress */}
      {loading && isActive && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 13 }}>{progress.message}</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent)' }}>{Math.round(progress.progress * 100)}%</span>
          </div>
          <div className="progress-bar-wrap"><div className="progress-bar-fill" style={{ width: `${progress.progress * 100}%` }} /></div>
        </div>
      )}

      {/* Output */}
      {outputPath && (
        <div className="card" style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 24 }}>✅</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, color: 'var(--success)' }}>{t('direct_dub.done')}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', wordBreak: 'break-all' }}>{outputPath}</div>
            </div>
          </div>
        </div>
      )}

      {error && <div style={{ marginTop: 16, padding: 12, background: 'rgba(239,68,68,0.1)', borderRadius: 'var(--radius-md)', color: 'var(--error)', fontSize: 13 }}>{error}</div>}
    </div>
  );
}
