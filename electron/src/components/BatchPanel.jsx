import React, { useState, useEffect } from 'react';
import { apiGet, apiPost } from '../utils/api';

export default function BatchPanel({ t, lastWsMessage }) {
  const [url, setUrl] = useState('');
  const [targetLang, setTargetLang] = useState('vi');
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(false);

  // Fetch initial queue
  useEffect(() => {
    apiGet('/api/batch/status').then(res => setJobs(res.jobs)).catch(console.error);
  }, []);

  // Handle real-time updates
  useEffect(() => {
    if (lastWsMessage?.type === 'batch_update' && lastWsMessage.job) {
      setJobs(prev => {
        const exists = prev.find(j => j.id === lastWsMessage.job.id);
        if (exists) return prev.map(j => j.id === lastWsMessage.job.id ? lastWsMessage.job : j);
        return [...prev, lastWsMessage.job];
      });
    }
  }, [lastWsMessage]);

  const handleAddJob = () => {
    if (!url.trim()) return;
    const newJob = {
      id: Math.random().toString(36).substring(2, 10),
      url: url.trim(),
      source_language: 'auto',
      target_language: targetLang,
      status: 'pending',
      progress: 0
    };
    setJobs([...jobs, newJob]);
    setUrl('');
  };

  const handleStartQueue = async () => {
    const pendingJobs = jobs.filter(j => j.status === 'pending');
    if (pendingJobs.length === 0) return;
    
    setLoading(true);
    try {
      await apiPost('/api/batch/start', { jobs: pendingJobs });
      // The backend will broadcast updates
    } catch (e) {
      console.error("Batch start error", e);
    }
    setLoading(false);
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'done': return 'var(--success)';
      case 'error': return 'var(--error)';
      case 'processing': return 'var(--accent)';
      default: return 'var(--text-muted)';
    }
  };

  return (
    <div style={{ maxWidth: 800, margin: '0 auto' }}>
      <h2 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>{t('batch.title')}</h2>

      <div className="card" style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end' }}>
          <div className="input-group" style={{ flex: 1, marginBottom: 0 }}>
            <label className="input-label">Video URL</label>
            <input className="input" placeholder="YouTube or video URL..." value={url} onChange={e => setUrl(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleAddJob()} />
          </div>
          <div className="input-group" style={{ width: 150, marginBottom: 0 }}>
            <label className="input-label">{t('translate.target_lang')}</label>
            <select className="input" value={targetLang} onChange={e => setTargetLang(e.target.value)}>
              <option value="vi">🇻🇳 Tiếng Việt</option>
              <option value="en">🇬🇧 English</option>
            </select>
          </div>
          <button className="btn btn-secondary" onClick={handleAddJob} disabled={!url.trim()}>
            + {t('batch.add_url')}
          </button>
        </div>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ fontSize: 16, fontWeight: 600 }}>Queue ({jobs.length})</h3>
          <button className="btn btn-primary" onClick={handleStartQueue} disabled={loading || !jobs.some(j => j.status === 'pending')}>
            {t('batch.start_all')}
          </button>
        </div>

        {jobs.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
            No jobs in queue
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {jobs.map(job => (
              <div key={job.id} style={{ padding: 16, background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                  <div style={{ fontWeight: 500, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 400 }} title={job.url}>
                    {job.url}
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: getStatusColor(job.status), textTransform: 'uppercase' }}>
                    {t(`batch.${job.status}`)}
                  </div>
                </div>
                
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>
                  <span>{job.id} • Target: {job.target_language.toUpperCase()}</span>
                  {job.status === 'processing' && <span>{Math.round(job.progress * 100)}%</span>}
                </div>

                {(job.status === 'processing' || job.status === 'done') && (
                  <div className="progress-bar-wrap" style={{ height: 4 }}>
                    <div className="progress-bar-fill" style={{ width: `${job.progress * 100}%`, background: job.status === 'done' ? 'var(--success)' : 'var(--accent)' }} />
                  </div>
                )}
                
                {job.error && (
                  <div style={{ marginTop: 8, color: 'var(--error)', fontSize: 12 }}>{job.error}</div>
                )}
                
                {job.output_path && (
                  <div style={{ marginTop: 8, fontSize: 12, display: 'flex', gap: 4 }}>
                    <span style={{ color: 'var(--success)' }}>Output:</span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{job.output_path}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
