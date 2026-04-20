import React, { useState } from 'react';
import { apiPost } from '../utils/api';

const MODELS = ['tiny', 'base', 'small', 'medium', 'large-v3'];

export default function TranscriptionPanel({ t, videoInfo, initialSegments, onComplete, progress }) {
  const [model, setModel] = useState('medium');
  const [language, setLanguage] = useState('');
  const [loading, setLoading] = useState(false);
  const [segments, setSegments] = useState(initialSegments || []);
  const [editIdx, setEditIdx] = useState(-1);
  const [error, setError] = useState('');
  const [detectedLang, setDetectedLang] = useState('');

  const handleTranscribe = async () => {
    if (!videoInfo) return;
    setLoading(true); setError('');
    try {
      const res = await apiPost('/api/transcribe', {
        video_id: videoInfo.video_id,
        model_size: model,
        language: language,
      });
      setSegments(res.segments);
      setDetectedLang(res.language);
    } catch (e) { setError(e.message); }
    setLoading(false);
  };

  const updateSegment = (idx, text) => {
    const updated = [...segments];
    updated[idx] = { ...updated[idx], text };
    setSegments(updated);
  };

  const fmt = (s) => {
    const m = Math.floor(s / 60);
    const sec = (s % 60).toFixed(1);
    return `${m}:${sec.padStart(4, '0')}`;
  };

  return (
    <div>
      <h2 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>{t('transcribe.title')}</h2>

      {/* Video info card */}
      {videoInfo && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="video-meta">
            <div className="meta-item"><div className="meta-label">{t('common.orientation')}</div><div className="meta-value">{videoInfo.orientation === 'vertical' ? '📱 ' + t('common.vertical') : '🖥️ ' + t('common.horizontal')}</div></div>
            <div className="meta-item"><div className="meta-label">{t('transcribe.duration')}</div><div className="meta-value">{fmt(videoInfo.duration)}</div></div>
            <div className="meta-item"><div className="meta-label">{t('preview.resolution')}</div><div className="meta-value">{videoInfo.width}×{videoInfo.height}</div></div>
          </div>
        </div>
      )}

      {/* Controls */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 16, alignItems: 'end' }}>
          <div className="input-group">
            <label className="input-label">{t('transcribe.model')}</label>
            <select className="input" value={model} onChange={e => setModel(e.target.value)}>
              {MODELS.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div className="input-group">
            <label className="input-label">{t('transcribe.language')}</label>
            <select className="input" value={language} onChange={e => setLanguage(e.target.value)}>
              <option value="">{t('transcribe.auto_detect')}</option>
              <option value="en">English</option>
              <option value="vi">Tiếng Việt</option>
              <option value="zh">中文</option>
              <option value="ja">日本語</option>
              <option value="ko">한국어</option>
              <option value="fr">Français</option>
              <option value="de">Deutsch</option>
              <option value="es">Español</option>
            </select>
          </div>
          <button className="btn btn-primary" onClick={handleTranscribe} disabled={loading}>
            {loading ? t('common.loading') : t('transcribe.start_btn')}
          </button>
        </div>
      </div>

      {/* Segments */}
      {segments.length > 0 && (
        <div className="card">
          <div className="card-title">
            {t('transcribe.segments')}: {segments.length}
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 12, alignItems: 'center' }}>
              {detectedLang && <span style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}>
                Detected: {detectedLang.toUpperCase()}</span>}
              <button className="btn btn-secondary btn-sm" onClick={() => setSegments([])}>
                Xóa kết quả
              </button>
            </div>
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>{t('transcribe.edit_hint')}</p>
          <div className="segment-list">
            {segments.map((seg, i) => (
              <div key={seg.id} className="segment-item" onClick={() => setEditIdx(i)}>
                <span className="segment-time">{fmt(seg.start)}</span>
                {editIdx === i ? (
                  <textarea className="segment-text-edit" value={seg.text} rows={2}
                    onChange={e => updateSegment(i, e.target.value)}
                    onBlur={() => setEditIdx(-1)} autoFocus />
                ) : (
                  <span className="segment-text">{seg.text}</span>
                )}
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{fmt(seg.end)}</span>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn btn-primary" onClick={() => onComplete(segments, detectedLang)}>
              {t('common.next')} →
            </button>
          </div>
        </div>
      )}

      {error && <div style={{ marginTop: 16, padding: 12, background: 'rgba(239,68,68,0.1)', borderRadius: 'var(--radius-md)', color: 'var(--error)', fontSize: 13 }}>{error}</div>}
    </div>
  );
}
