import React from 'react';

export default function PreviewPanel({ t, outputPath, videoInfo }) {
  const videoUrl = outputPath ? `http://127.0.0.1:8765/output/${outputPath.split(/[/\\]/).pop()}` : '';

  const formatSize = (bytes) => {
    if (!bytes) return '—';
    if (bytes > 1e9) return (bytes / 1e9).toFixed(1) + ' GB';
    if (bytes > 1e6) return (bytes / 1e6).toFixed(1) + ' MB';
    return (bytes / 1e3).toFixed(0) + ' KB';
  };

  const fmt = (s) => {
    if (!s) return '—';
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${String(sec).padStart(2, '0')}`;
  };

  return (
    <div>
      <h2 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>{t('preview.title')}</h2>

      {outputPath ? (
        <>
          <div className="card" style={{ marginBottom: 20 }}>
            <div className="video-preview">
              <video src={videoUrl} controls style={{ width: '100%', maxHeight: 500 }} />
            </div>
          </div>

          <div className="card">
            <div className="video-meta">
              <div className="meta-item">
                <div className="meta-label">{t('preview.duration')}</div>
                <div className="meta-value">{fmt(videoInfo?.duration)}</div>
              </div>
              <div className="meta-item">
                <div className="meta-label">{t('preview.resolution')}</div>
                <div className="meta-value">{videoInfo?.width}×{videoInfo?.height}</div>
              </div>
              <div className="meta-item">
                <div className="meta-label">{t('common.orientation')}</div>
                <div className="meta-value">{videoInfo?.orientation === 'vertical' ? '📱 ' + t('common.vertical') : '🖥️ ' + t('common.horizontal')}</div>
              </div>
            </div>

            <div style={{ marginTop: 20, display: 'flex', gap: 12, justifyContent: 'center' }}>
              <a href={videoUrl} download className="btn btn-primary" style={{ textDecoration: 'none' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                {t('preview.download')}
              </a>
            </div>
          </div>
        </>
      ) : (
        <div className="card" style={{ textAlign: 'center', padding: 60 }}>
          <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1" style={{ opacity: 0.4 }}>
            <polygon points="5 3 19 12 5 21 5 3"/>
          </svg>
          <p style={{ marginTop: 16, color: 'var(--text-muted)' }}>No video generated yet. Complete the previous steps first.</p>
        </div>
      )}
    </div>
  );
}
