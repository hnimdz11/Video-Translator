import React, { useState } from 'react';
import { apiPost } from '../utils/api';

export default function GeneratePanel({ t, videoInfo, translatedSegments, ttsSegments, targetLang, onComplete, progress }) {
  const [ttsVolume, setTtsVolume] = useState(1.0);
  const [originalVolume, setOriginalVolume] = useState(0.15);
  const [codec, setCodec] = useState('auto');
  const [bitrate, setBitrate] = useState('auto');
  const [resolution, setResolution] = useState('original');
  const [aspectRatio, setAspectRatio] = useState('original');
  const [subtitlePosition, setSubtitlePosition] = useState('bottom');
  const [subtitleStyle, setSubtitleStyle] = useState({
    font_name: 'Arial',
    font_size: 24,
    primary_color: '#ffffff',
    outline_color: '#000000',
    back_color: '#00000080',
    outline_width: 2,
    bold: false,
    italic: false,
  });
  
  const [previewImage, setPreviewImage] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const hasTTS = ttsSegments && ttsSegments.length > 0;
  
  const handlePreview = async () => {
    setPreviewLoading(true); setError('');
    try {
      const res = await apiPost('/api/preview_frame', {
        video_id: videoInfo.video_id,
        translated_segments: translatedSegments,
        subtitle_position: subtitlePosition,
        subtitle_style: subtitleStyle,
        resolution,
        aspect_ratio: aspectRatio,
      });
      setPreviewImage(res.image_url);
    } catch (e) { setError(e.message); }
    setPreviewLoading(false);
  };
  
  const updateStyle = (key, val) => setSubtitleStyle(prev => ({ ...prev, [key]: val }));

  const handleGenerate = async () => {
    setLoading(true); setError('');
    try {
      const compRes = await apiPost('/api/compose', {
        video_id: videoInfo.video_id,
        translated_segments: translatedSegments,
        tts_segments: hasTTS ? ttsSegments : [],
        include_tts: hasTTS,
        tts_volume: ttsVolume,
        original_volume: originalVolume,
        codec, bitrate,
        resolution, aspect_ratio: aspectRatio,
        subtitle_position: subtitlePosition,
        subtitle_style: subtitleStyle,
      });
      onComplete(compRes.output_path);
    } catch (e) { setError(e.message); }
    setLoading(false);
  };

  const isActive = progress.stage === 'compose' && progress.progress > 0 && progress.progress < 1;

  return (
    <div>
      <h2 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>{t('generate.title')}</h2>

      <div className="card" style={{ marginBottom: 20 }}>
        {/* TTS info */}
        <div style={{ padding: 12, background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 18 }}>{hasTTS ? '🔊' : '🔇'}</span>
            <span style={{ fontSize: 14, fontWeight: 500 }}>
              {hasTTS ? `${ttsSegments.length} TTS segments ready` : 'No TTS audio (subtitles only)'}
            </span>
          </div>
        </div>

        {/* Volume controls */}
        {hasTTS && (
          <div style={{ marginBottom: 16, padding: 16, background: 'var(--bg-input)', borderRadius: 'var(--radius-md)' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
              <div className="input-group">
                <label className="input-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{t('generate.tts_volume')}</span>
                  <span style={{ color: 'var(--accent)', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{Math.round(ttsVolume * 100)}%</span>
                </label>
                <input type="range" min="0" max="200" step="5" value={ttsVolume * 100}
                  onChange={e => setTtsVolume(parseInt(e.target.value) / 100)}
                  style={{ width: '100%', accentColor: 'var(--accent)' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)' }}>
                  <span>0%</span><span>100%</span><span>200%</span>
                </div>
              </div>
              <div className="input-group">
                <label className="input-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{t('generate.original_volume')}</span>
                  <span style={{ color: 'var(--accent)', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{Math.round(originalVolume * 100)}%</span>
                </label>
                <input type="range" min="0" max="100" step="5" value={originalVolume * 100}
                  onChange={e => setOriginalVolume(parseInt(e.target.value) / 100)}
                  style={{ width: '100%', accentColor: 'var(--accent)' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)' }}>
                  <span>0%</span><span>50%</span><span>100%</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Video & Subtitle Settings Tabs? Or just layout */}
        <div style={{ marginBottom: 16 }}>
          <h3 style={{ fontSize: 16, marginBottom: 12 }}>Cài đặt Video & Phụ đề</h3>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 12 }}>
            <div className="input-group">
              <label className="input-label">Độ phân giải (Resolution)</label>
              <select className="input" value={resolution} onChange={e => setResolution(e.target.value)}>
                <option value="original">Giữ nguyên bản (Original)</option>
                <option value="2160">4K (2160p)</option>
                <option value="1080">Full HD (1080p)</option>
                <option value="720">HD (720p)</option>
                <option value="480">SD (480p)</option>
              </select>
            </div>
            <div className="input-group">
              <label className="input-label">Tỷ lệ khung hình (Aspect Ratio)</label>
              <select className="input" value={aspectRatio} onChange={e => setAspectRatio(e.target.value)}>
                <option value="original">Giữ nguyên bản (Original)</option>
                <option value="16:9">16:9 (Ngang - Youtube)</option>
                <option value="9:16">9:16 (Dọc - Tiktok/Shorts)</option>
                <option value="1:1">1:1 (Vuông - Instagram)</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 12 }}>
            <div className="input-group">
              <label className="input-label">Vị trí phụ đề</label>
              <div className="tabs" style={{ maxWidth: 200 }}>
                <button className={`tab ${subtitlePosition === 'top' ? 'active' : ''}`} onClick={() => setSubtitlePosition('top')}>{t('translate.top')}</button>
                <button className={`tab ${subtitlePosition === 'bottom' ? 'active' : ''}`} onClick={() => setSubtitlePosition('bottom')}>{t('translate.bottom')}</button>
              </div>
            </div>
            <div className="input-group">
              <label className="input-label">Font chữ phụ đề</label>
              <select className="input" value={subtitleStyle.font_name} onChange={e => updateStyle('font_name', e.target.value)}>
                <option value="Arial">Arial</option>
                <option value="Times New Roman">Times New Roman</option>
                <option value="Tahoma">Tahoma</option>
                <option value="Verdana">Verdana</option>
                <option value="Roboto">Roboto</option>
                <option value="Be Vietnam Pro">Be Vietnam Pro</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 12 }}>
            <div className="input-group">
              <label className="input-label">Cỡ chữ</label>
              <input className="input" type="number" value={subtitleStyle.font_size} onChange={e => updateStyle('font_size', parseInt(e.target.value))} />
            </div>
            <div className="input-group">
              <label className="input-label">Độ dày viền</label>
              <input className="input" type="number" value={subtitleStyle.outline_width} onChange={e => updateStyle('outline_width', parseInt(e.target.value))} />
            </div>
            <div className="input-group">
              <label className="input-label">Màu chữ</label>
              <input type="color" value={subtitleStyle.primary_color?.slice(0, 7) || '#ffffff'} onChange={e => updateStyle('primary_color', e.target.value)} style={{ width: '100%', height: 36, border: 'none', borderRadius: 8, cursor: 'pointer' }} />
            </div>
            <div className="input-group">
              <label className="input-label">Màu viền</label>
              <input type="color" value={subtitleStyle.outline_color?.slice(0, 7) || '#000000'} onChange={e => updateStyle('outline_color', e.target.value)} style={{ width: '100%', height: 36, border: 'none', borderRadius: 8, cursor: 'pointer' }} />
            </div>
          </div>
          
          {/* Preview Action */}
          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-start' }}>
            <button className="btn btn-secondary" onClick={handlePreview} disabled={previewLoading}>
              {previewLoading ? 'Đang tạo Preview...' : '📺 Xem trước Phụ đề (Preview)'}
            </button>
          </div>
          
          {previewImage && (
            <div style={{ marginTop: 16, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border)' }}>
              <img src={previewImage} alt="Subtitle Preview" style={{ width: '100%', height: 'auto', display: 'block' }} />
            </div>
          )}
        </div>

        {/* Codec / Bitrate */}
        <h3 style={{ fontSize: 16, marginBottom: 12, marginTop: 24 }}>Cài đặt Xuất Video</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <div className="input-group">
            <label className="input-label">{t('generate.codec')}</label>
            <select className="input" value={codec} onChange={e => setCodec(e.target.value)}>
              <option value="auto">{t('generate.auto')} (H.264)</option>
              <option value="h264">H.264</option>
              <option value="h265">H.265 (HEVC)</option>
            </select>
          </div>
          <div className="input-group">
            <label className="input-label">{t('generate.bitrate')}</label>
            <select className="input" value={bitrate} onChange={e => setBitrate(e.target.value)}>
              <option value="auto">{t('generate.auto')}</option>
              <option value="3M">3 Mbps (720p)</option>
              <option value="5M">5 Mbps (1080p)</option>
              <option value="8M">8 Mbps (1080p HQ)</option>
              <option value="15M">15 Mbps (4K)</option>
            </select>
          </div>
        </div>

        <div style={{ marginTop: 24, display: 'flex', justifyContent: 'center' }}>
          <button className="btn btn-primary" style={{ padding: '14px 48px', fontSize: 16 }} onClick={handleGenerate} disabled={loading}>
            {loading ? t('generate.generating') : t('generate.start_btn')}
          </button>
        </div>
      </div>

      {/* Progress */}
      {loading && isActive && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: 13 }}>{progress.message}</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent)' }}>{Math.round(progress.progress * 100)}%</span>
          </div>
          <div className="progress-bar-wrap"><div className="progress-bar-fill" style={{ width: `${progress.progress * 100}%` }} /></div>
        </div>
      )}

      {error && <div style={{ marginTop: 16, padding: 12, background: 'rgba(239,68,68,0.1)', borderRadius: 'var(--radius-md)', color: 'var(--error)', fontSize: 13 }}>{error}</div>}
    </div>
  );
}
