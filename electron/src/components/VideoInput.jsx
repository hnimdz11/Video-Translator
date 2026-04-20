import React, { useState, useRef } from 'react';
import { apiPost, apiUpload } from '../utils/api';

export default function VideoInput({ t, onComplete, progress }) {
  const [tab, setTab] = useState('url');
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef();

  const handleDownload = async () => {
    if (!url.trim()) return;
    setLoading(true); setError('');
    try {
      const info = await apiPost('/api/video/download', { url: url.trim() });
      onComplete(info);
    } catch (e) { setError(e.message); }
    setLoading(false);
  };

  const handleFile = async (file) => {
    if (!file) return;
    setLoading(true); setError('');
    try {
      const info = await apiUpload('/api/video/upload', file);
      onComplete(info);
    } catch (e) {
      setError(typeof e === 'object' ? (e.message || 'Upload failed') : String(e));
    }
    setLoading(false);
  };

  const handleLocalPath = async (path) => {
    setLoading(true); setError('');
    try {
      const info = await apiPost('/api/video/local', { file_path: path });
      onComplete(info);
    } catch (e) { setError(e.message); }
    setLoading(false);
  };

  const handleDrop = (e) => {
    e.preventDefault(); setDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      // In Electron, dropped files have a .path property with the local path
      if (file.path) {
        handleLocalPath(file.path);
      } else {
        handleFile(file);
      }
    }
  };

  const handleBrowse = async () => {
    if (window.electronAPI) {
      const path = await window.electronAPI.selectFile();
      if (path) handleLocalPath(path);
    } else {
      fileRef.current?.click();
    }
  };

  return (
    <div>
      <h2 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>{t('input.title')}</h2>

      <div className="tabs" style={{ marginBottom: 24, maxWidth: 400 }}>
        <button className={`tab ${tab === 'url' ? 'active' : ''}`} onClick={() => setTab('url')}>{t('input.tab_url')}</button>
        <button className={`tab ${tab === 'file' ? 'active' : ''}`} onClick={() => setTab('file')}>{t('input.tab_file')}</button>
      </div>

      {tab === 'url' ? (
        <div className="card">
          <div style={{ display: 'flex', gap: 12 }}>
            <input className="input" style={{ flex: 1 }} placeholder={t('input.url_placeholder')} value={url} onChange={e => setUrl(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleDownload()} disabled={loading} />
            <button className="btn btn-primary" onClick={handleDownload} disabled={loading || !url.trim()}>
              {loading ? t('input.downloading') : t('input.download_btn')}
            </button>
          </div>
          {loading && progress.stage === 'download' && (
            <div style={{ marginTop: 16 }}>
              <div className="progress-bar-wrap"><div className="progress-bar-fill" style={{ width: `${progress.progress * 100}%` }} /></div>
              <div className="progress-stage"><span className="loading">●</span> {progress.message}</div>
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          <div className={`upload-zone ${dragOver ? 'drag-over' : ''}`}
            onDragOver={e => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={handleBrowse}>
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
            </svg>
            <p style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{t('input.upload_hint')}</p>
            <p>{t('input.supported')}</p>
            <button className="btn btn-secondary btn-sm" onClick={e => { e.stopPropagation(); handleBrowse(); }}>
              {t('input.upload_btn')}
            </button>
          </div>
          <input ref={fileRef} type="file" hidden accept="video/*" onChange={e => handleFile(e.target.files?.[0])} />
          {loading && <p className="loading" style={{ marginTop: 12, textAlign: 'center' }}>{t('input.processing')}</p>}
        </div>
      )}

      {error && <div style={{ marginTop: 16, padding: 12, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 'var(--radius-md)', color: 'var(--error)', fontSize: 13 }}>{error}</div>}
    </div>
  );
}
