import React, { useState, useRef, useEffect } from 'react';
import { apiPost, apiGet } from '../utils/api';

const API_BASE = 'http://127.0.0.1:8765';
const GEMINI_VOICES = [
  'Puck', 'Charon', 'Kore', 'Fenrir', 'Aoede'
];

export default function TTSPanel({ t, videoInfo, translatedSegments, targetLang, onComplete, progress, lastWsMessage }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [ttsResults, setTtsResults] = useState([]);
  const [playingId, setPlayingId] = useState(null);
  const [provider, setProvider] = useState('edge-tts');
  const [geminiModel, setGeminiModel] = useState('gemini-3.1-flash-tts-preview');
  const [geminiVoice, setGeminiVoice] = useState('Kore');
  const [edgeVoice, setEdgeVoice] = useState('vi-VN-HoaiMyNeural');
  const [piperModels, setPiperModels] = useState([]);
  const [piperVoice, setPiperVoice] = useState('vi_VN-vais1000-medium');
  const [vieneuVoices, setVieneuVoices] = useState([]);
  const [vieneuVoice, setVieneuVoice] = useState('Bích Ngọc (Nữ - Miền Bắc)');
  const [vieneuTurbo, setVieneuTurbo] = useState(true);
  const [vieneuTemp, setVieneuTemp] = useState(0.4);
  const [rate, setRate] = useState(1.0);
  const [pitch, setPitch] = useState(0);
  const audioRef = useRef(new Audio());

  React.useEffect(() => {
    apiGet('/api/piper/models')
      .then(res => setPiperModels(res.models || []))
      .catch(e => console.error('Failed to fetch piper models', e));
    
    apiGet('/api/vieneu/voices')
      .then(res => setVieneuVoices(res.voices || []))
      .catch(e => console.error('Failed to fetch vieneu voices', e));
  }, []);

  // Real-time update from WebSocket
  useEffect(() => {
    if (lastWsMessage?.stage === 'tts' && lastWsMessage?.data?.tts_segment) {
      const seg = lastWsMessage.data.tts_segment;
      setTtsResults(prev => {
        const map = new Map(prev.map(s => [s.id, s]));
        map.set(seg.id, seg);
        return Array.from(map.values()).sort((a, b) => a.id - b.id);
      });
    }
  }, [lastWsMessage]);

  const handleGenerate = async () => {
    setLoading(true); setError(''); setTtsResults([]);
    try {
      const res = await apiPost('/api/tts', {
        video_id: videoInfo.video_id,
        segments: translatedSegments,
        target_language: targetLang || 'vi',
        provider: provider,
        voice: provider === 'gemini-tts' ? geminiVoice : 
               (provider === 'piper-tts' ? piperVoice : 
               (provider === 'vieneu-tts' ? vieneuVoice : edgeVoice)),
        gemini_model: provider === 'gemini-tts' ? geminiModel : null,
        rate: rate === 1.0 ? "+0%" : `${rate > 1 ? '+' : ''}${Math.round((rate - 1) * 100)}%`,
        pitch: pitch === 0 ? "+0Hz" : `${pitch > 0 ? '+' : ''}${pitch}Hz`,
        vieneu_turbo: vieneuTurbo,
        vieneu_temperature: vieneuTemp
      });
      setTtsResults(res.segments || []);
    } catch (e) { setError(e.message); }
    setLoading(false);
  };

  const handlePlay = (seg) => {
    const audio = audioRef.current;
    if (playingId === seg.id) { audio.pause(); setPlayingId(null); return; }
    const url = `${API_BASE}/api/tts/preview?path=${encodeURIComponent(seg.audio_path)}`;
    audio.src = url;
    audio.play().catch(() => {});
    setPlayingId(seg.id);
    audio.onended = () => setPlayingId(null);
  };

  const fmt = (s) => `${Math.floor(s/60)}:${Math.floor(s%60).toString().padStart(2,'0')}`;
  const isActive = progress.stage === 'tts' && progress.progress > 0 && progress.progress < 1;

  return (
    <div>
      <h2 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>{t('tts_step.title')}</h2>

      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
          <div className="input-group">
            <label className="input-label">{t('settings.provider')}</label>
            <select className="input" value={provider} onChange={e => setProvider(e.target.value)}>
              <option value="edge-tts">Edge TTS (Free)</option>
              <option value="gemini-tts">Gemini AI TTS</option>
              <option value="piper-tts">Piper TTS (Local/Offline)</option>
              <option value="vieneu-tts">VieNeu-TTS (Vietnamese Premium)</option>
            </select>
          </div>
          {provider === 'gemini-tts' && (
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
          )}
          {provider === 'edge-tts' && (
            <div className="input-group">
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
          {provider === 'piper-tts' && (
            <div className="input-group">
              <label className="input-label">{t('settings.voice')} (Piper)</label>
              <select className="input" value={piperVoice} onChange={e => setPiperVoice(e.target.value)}>
                {piperModels.map(m => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>
          )}
          {provider === 'vieneu-tts' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, width: '100%', gridColumn: 'span 2' }}>
              <div className="input-group">
                <label className="input-label">{t('settings.voice')} (VieNeu)</label>
                <select className="input" value={vieneuVoice} onChange={e => setVieneuVoice(e.target.value)}>
                  {vieneuVoices.map(m => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              </div>
              <div className="input-group" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label className="input-label">Tùy chỉnh</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <label className="checkbox-container" style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input type="checkbox" checked={vieneuTurbo} onChange={e => setVieneuTurbo(e.target.checked)} />
                    Turbo Mode (GGUF)
                  </label>
                  <div style={{ flex: 1 }}>
                    <label className="input-label" style={{ fontSize: 11, marginBottom: 4, display: 'block' }}>Nhiệt độ (Temp): {vieneuTemp}</label>
                    <input type="range" min="0.1" max="1.0" step="0.1" value={vieneuTemp} onChange={e => setVieneuTemp(parseFloat(e.target.value))} style={{ width: '100%' }} />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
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
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <button className="btn btn-primary" onClick={handleGenerate} disabled={loading}>
            {loading ? t('tts_step.generating') : t('tts_step.generate_btn')}
          </button>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {translatedSegments.length} {t('tts_step.segments_count')}
          </span>
        </div>
        {isActive && (
          <div style={{ marginTop: 16 }}>
            <div className="progress-bar-wrap"><div className="progress-bar-fill" style={{ width: `${progress.progress*100}%` }} /></div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>{progress.message}</div>
          </div>
        )}
      </div>

      {ttsResults.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 16 }}>{t('tts_step.results')} ({ttsResults.length})</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 400, overflowY: 'auto' }}>
            {ttsResults.map((seg) => {
              const orig = translatedSegments.find(s => s.id === seg.id);
              const ok = seg.duration <= seg.original_duration * 1.1;
              return (
                <div key={seg.id} style={{
                  display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px',
                  background: 'var(--bg-input)', borderRadius: 'var(--radius-md)',
                  border: playingId === seg.id ? '1px solid var(--accent)' : '1px solid transparent',
                }}>
                  <button onClick={() => handlePlay(seg)} style={{
                    width: 34, height: 34, borderRadius: '50%', border: 'none', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                    background: playingId === seg.id ? 'var(--accent)' : 'var(--border)',
                    color: playingId === seg.id ? '#fff' : 'var(--text-primary)', transition: 'all 0.2s',
                  }}>
                    {playingId === seg.id
                      ? <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
                      : <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21"/></svg>}
                  </button>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {orig?.translated_text || `Segment ${seg.id}`}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{fmt(seg.start)} • {seg.duration.toFixed(1)}s</div>
                  </div>
                  <div style={{
                    padding: '2px 8px', borderRadius: 12, fontSize: 11, fontWeight: 600,
                    background: ok ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                    color: ok ? 'var(--success)' : 'var(--error)',
                  }}>{seg.duration.toFixed(1)}s / {seg.original_duration.toFixed(1)}s</div>
                </div>
              );
            })}
          </div>
          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn btn-primary" onClick={() => onComplete(ttsResults)}>{t('common.next')} →</button>
          </div>
        </div>
      )}
      {error && <div style={{ marginTop: 16, padding: 12, background: 'rgba(239,68,68,0.1)', borderRadius: 'var(--radius-md)', color: 'var(--error)', fontSize: 13 }}>{error}</div>}
    </div>
  );
}
