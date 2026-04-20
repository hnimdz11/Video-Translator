import React, { useState, useEffect } from 'react';
import { apiGet, apiPost } from '../utils/api';

const GEMINI_MODELS = [
  { value: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
  { value: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
  { value: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash Lite' },
  { value: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro (Preview)' },
  { value: 'gemini-3-flash-preview', label: 'Gemini 3 Flash (Preview)' },
  { value: 'gemini-3.1-flash-lite-preview', label: 'Gemini 3.1 Flash Lite (Preview)' },
];

export default function TranslationPanel({ t, segments, initialTranslated, detectedLang, onComplete, progress, lastWsMessage }) {
  const [provider, setProvider] = useState('');
  const [targetLang, setTargetLang] = useState('vi');
  const [bilingual, setBilingual] = useState(false);
  const [loading, setLoading] = useState(false);
  const [translated, setTranslated] = useState(initialTranslated || []);
  const [editIdx, setEditIdx] = useState(-1);
  const [error, setError] = useState('');
  
  const [llmSettings, setLlmSettings] = useState(null);
  const [ollamaModels, setOllamaModels] = useState([]);
  const [fetchingOllama, setFetchingOllama] = useState(false);
  const [ollamaError, setOllamaError] = useState('');
  
  const [testResult, setTestResult] = useState('');
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => {
    apiGet('/api/settings').then(res => {
      setLlmSettings(res.llm);
    }).catch(() => {});
  }, []);

  // Real-time update from WebSocket
  useEffect(() => {
    if (lastWsMessage?.stage === 'translate' && lastWsMessage?.data?.translated_batch) {
      const newSegments = lastWsMessage.data.translated_batch;
      setTranslated(prev => {
        // Create a map of existing segments for efficient merging
        const map = new Map(prev.map(s => [s.id, s]));
        newSegments.forEach(s => map.set(s.id, s));
        // Sort by id to maintain order
        return Array.from(map.values()).sort((a, b) => a.id - b.id);
      });
    }
  }, [lastWsMessage]);

  const updateLlm = (key, value) => {
    setLlmSettings(prev => ({ ...prev, [key]: value }));
  };

  const fetchOllamaModels = async () => {
    if (!llmSettings?.base_url) return;
    setFetchingOllama(true); setOllamaError('');
    try {
      const res = await apiGet(`/api/ollama/models?base_url=${encodeURIComponent(llmSettings.base_url)}`);
      setOllamaModels(res.models || []);
      if (res.models && res.models.length > 0 && !res.models.includes(llmSettings.model)) {
        updateLlm('model', res.models[0]);
      }
    } catch(e) {
      setOllamaError(e.message);
    }
    setFetchingOllama(false);
  };

  const handleTranslate = async () => {
    setLoading(true); setError('');
    try {
      if (llmSettings) {
        await apiPost('/api/settings', { section: 'llm', values: llmSettings });
      }
      
      const res = await apiPost('/api/translate', {
        video_id: 'current',
        segments, source_language: detectedLang, target_language: targetLang, bilingual,
        provider: llmSettings?.provider || undefined,
      });
      setTranslated(res.segments);
    } catch (e) { setError(e.message); }
    setLoading(false);
  };

  const updateTranslation = (idx, text) => {
    const u = [...translated];
    u[idx] = { ...u[idx], translated_text: text };
    setTranslated(u);
  };

  const fmt = (s) => `${Math.floor(s/60)}:${(s%60).toFixed(1).padStart(4,'0')}`;

  return (
    <div>
      <h2 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>{t('translate.title')}</h2>

      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
          <div className="input-group">
            <label className="input-label">Nguồn dịch (Provider)</label>
            <select className="input" value={llmSettings?.provider || 'google-free'} onChange={e => updateLlm('provider', e.target.value)}>
              <option value="gemini">Google Gemini (AI)</option>
              <option value="google-free">Google Translate (Miễn phí)</option>
              <option value="openai">OpenAI</option>
              <option value="ollama">Ollama (Cục bộ)</option>
            </select>
          </div>
          <div className="input-group">
            <label className="input-label">{t('translate.source_lang')}</label>
            <input className="input" value={detectedLang.toUpperCase()} disabled />
          </div>
          <div className="input-group">
            <label className="input-label">{t('translate.target_lang')}</label>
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
        </div>

        {/* LLM Settings UI */}
        {llmSettings && llmSettings.provider !== 'google-free' && (
          <div style={{ marginTop: 24, padding: 16, backgroundColor: 'var(--bg-secondary)', borderRadius: 8 }}>
            <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 12, color: 'var(--text-muted)' }}>Cấu hình AI</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              {/* API Keys */}
              {llmSettings.provider !== 'ollama' && (
                <div className="input-group" style={{ gridColumn: '1 / -1' }}>
                  <label className="input-label">{t('settings.api_key')} (Có thể nhập nhiều key)</label>
                  {(() => {
                    const keys = llmSettings.api_key ? llmSettings.api_key.split(',').map(k => k.trim()) : [''];
                    if (keys.length === 0) keys.push('');
                    
                    return keys.map((key, idx) => (
                      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }} key={idx}>
                        <input className="input" type="password" value={key} 
                          onChange={e => {
                            const newKeys = [...keys];
                            newKeys[idx] = e.target.value;
                            updateLlm('api_key', newKeys.filter(k => k.trim() || k === '').join(','));
                          }} 
                          placeholder={llmSettings.provider === 'gemini' ? 'AIza...' : 'sk-...'} 
                        />
                        {idx === keys.length - 1 ? (
                          <button className="btn btn-secondary btn-sm" style={{ width: 36, height: 36, padding: 0 }} 
                            onClick={() => updateLlm('api_key', [...keys, ''].join(','))}>
                            +
                          </button>
                        ) : (
                          <button className="btn btn-secondary btn-sm" style={{ width: 36, height: 36, padding: 0 }} 
                            onClick={() => {
                              const newKeys = [...keys];
                              newKeys.splice(idx, 1);
                              updateLlm('api_key', newKeys.join(','));
                            }}>
                            -
                          </button>
                        )}
                      </div>
                    ));
                  })()}
                  
                  {/* Test Connection Button for Gemini */}
                  {llmSettings.provider === 'gemini' && (
                    <div style={{ marginTop: 8 }}>
                      <button className="btn btn-secondary btn-sm" onClick={async () => {
                        if (!llmSettings.api_key) { setTestResult('Vui lòng nhập API Key.'); return; }
                        setIsTesting(true); setTestResult('Đang kiểm tra kết nối...');
                        try {
                          const keys = llmSettings.api_key.split(',').map(k => k.trim()).filter(Boolean);
                          let successCount = 0; let lastError = '';
                          for (const key of keys) {
                            const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${key}`;
                            const res = await fetch(url);
                            if (res.ok) successCount++;
                            else { const data = await res.json(); lastError = data.error?.message || res.statusText; }
                          }
                          if (successCount === keys.length) setTestResult(`✅ Kết nối thành công ${keys.length} key!`);
                          else if (successCount > 0) setTestResult(`⚠️ Thành công ${successCount}/${keys.length} key. Lỗi: ${lastError}`);
                          else setTestResult(`❌ Lỗi toàn bộ key: ${lastError}`);
                        } catch (e) { setTestResult(`❌ Lỗi mạng: ${e.message}`); }
                        setIsTesting(false);
                      }} disabled={isTesting}>
                        {isTesting ? 'Đang test...' : 'Kiểm tra API Key'}
                      </button>
                      {testResult && <div style={{ marginTop: 8, fontSize: 13, color: testResult.includes('✅') ? 'var(--success)' : (testResult.includes('❌') ? 'var(--error)' : 'var(--text-muted)') }}>{testResult}</div>}
                    </div>
                  )}
                </div>
              )}

              {/* Ollama Base URL */}
              {llmSettings.provider === 'ollama' && (
                <div className="input-group" style={{ gridColumn: '1 / -1' }}>
                  <label className="input-label">{t('settings.base_url')}</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input className="input" value={llmSettings.base_url || ''} onChange={e => updateLlm('base_url', e.target.value)} placeholder="http://localhost:11434" />
                    <button type="button" className="btn btn-secondary btn-sm" onClick={fetchOllamaModels} disabled={fetchingOllama}>
                      {fetchingOllama ? 'Đang tải...' : 'Kiểm tra kết nối'}
                    </button>
                  </div>
                  {ollamaError && <div style={{ marginTop: 8, fontSize: 13, color: 'var(--error)' }}>{ollamaError}</div>}
                  {ollamaModels.length > 0 && !ollamaError && <div style={{ marginTop: 8, fontSize: 13, color: 'var(--success)' }}>Kết nối thành công! Đã tải {ollamaModels.length} models.</div>}
                </div>
              )}

              {/* OpenAI Base URL */}
              {llmSettings.provider === 'openai' && (
                <div className="input-group">
                  <label className="input-label">{t('settings.base_url')}</label>
                  <input className="input" value={llmSettings.base_url || ''} onChange={e => updateLlm('base_url', e.target.value)} placeholder="https://api.openai.com/v1" />
                </div>
              )}

              {/* Model */}
              <div className="input-group">
                <label className="input-label">{t('settings.model')}</label>
                {llmSettings.provider === 'gemini' ? (
                  <select className="input" value={llmSettings.model} onChange={e => updateLlm('model', e.target.value)}>
                    {GEMINI_MODELS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                ) : llmSettings.provider === 'ollama' && ollamaModels.length > 0 ? (
                  <select className="input" value={llmSettings.model} onChange={e => updateLlm('model', e.target.value)}>
                    {ollamaModels.map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                ) : (
                  <input className="input" value={llmSettings.model} onChange={e => updateLlm('model', e.target.value)} placeholder={llmSettings.provider === 'openai' ? 'gpt-4o-mini' : 'llama3'} />
                )}
              </div>

              {/* Temperature */}
              <div className="input-group">
                <label className="input-label">{t('settings.temperature')}: {llmSettings.temperature}</label>
                <input type="range" min="0" max="1" step="0.1" value={llmSettings.temperature} onChange={e => updateLlm('temperature', parseFloat(e.target.value))} style={{ width: '100%' }} />
              </div>
            </div>
          </div>
        )}

        <div style={{ marginTop: 16, display: 'flex', gap: 24, flexWrap: 'wrap' }}>
          <div className="toggle-row" style={{ flex: 1 }}>
            <div className="toggle-info">
              <span className="toggle-label">{t('translate.bilingual')}</span>
              <span className="toggle-desc">{t('translate.bilingual_desc')}</span>
            </div>
            <div className={`toggle ${bilingual ? 'active' : ''}`} onClick={() => setBilingual(!bilingual)} />
          </div>
        </div>

        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn btn-primary" onClick={handleTranslate} disabled={loading}>
            {loading ? t('common.loading') : t('translate.start_btn')}
          </button>
        </div>
      </div>

      {translated.length > 0 && (
        <div className="card">
          <div className="card-title">
            {t('translate.translated')}: {translated.length} {t('transcribe.segments').toLowerCase()}
            <button className="btn btn-secondary btn-sm" style={{ marginLeft: 'auto' }} onClick={() => setTranslated([])}>
              Xóa kết quả
            </button>
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>{t('translate.edit_hint')}</p>
          <div className="segment-list">
            {translated.map((seg, i) => (
              <div key={seg.id} className="segment-item segment-dual" onClick={() => setEditIdx(i)}>
                <span className="segment-time">{fmt(seg.start)}</span>
                <span className="segment-text segment-original">{seg.original_text}</span>
                {editIdx === i ? (
                  <textarea className="segment-text-edit" value={seg.translated_text} rows={2}
                    onChange={e => updateTranslation(i, e.target.value)} onBlur={() => setEditIdx(-1)} autoFocus />
                ) : (
                  <span className="segment-text" style={{ color: 'var(--accent)' }}>{seg.translated_text}</span>
                )}
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{fmt(seg.end)}</span>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn btn-primary" onClick={() => onComplete(translated, targetLang)}>
              {t('common.next')} →
            </button>
          </div>
        </div>
      )}

      {error && <div style={{ marginTop: 16, padding: 12, background: 'rgba(239,68,68,0.1)', borderRadius: 'var(--radius-md)', color: 'var(--error)', fontSize: 13 }}>{error}</div>}
    </div>
  );
}
