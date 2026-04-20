import React, { useState, useEffect } from 'react';
import { apiGet, apiPost } from '../utils/api';

const TABS = ['tab_app'];

export default function SettingsModal({ t, lang, setLang, theme, onClose }) {
  const [tab, setTab] = useState('tab_app');
  const [settings, setSettings] = useState(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    apiGet('/api/settings').then(setSettings).catch(() => {});
  }, []);

  const update = (section, key, value) => {
    setSettings(prev => ({ ...prev, [section]: { ...prev[section], [key]: value } }));
  };

  const handleSave = async () => {
    if (!settings) return;
    const sectionMap = { tab_app: 'app' };
    const section = sectionMap[tab];
    try {
      await apiPost('/api/settings', { section, values: settings[section] });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {}
  };


  if (!settings) return null;

  const renderTab = () => {
    switch (tab) {
      case 'tab_app': return (
        <>
          <div className="input-group">
            <label className="input-label">{t('settings.language')}</label>
            <select className="input" value={lang} onChange={e => { setLang(e.target.value); update('app', 'language', e.target.value); }}>
              <option value="en">English</option>
              <option value="vi">Tiếng Việt</option>
            </select>
          </div>
          <div className="input-group">
            <label className="input-label">{t('settings.theme')}</label>
            <div className="tabs" style={{ maxWidth: 200 }}>
              <button className={`tab ${theme === 'light' ? 'active' : ''}`} onClick={() => { document.documentElement.setAttribute('data-theme', 'light'); update('app', 'theme', 'light'); }}>{t('settings.light')}</button>
              <button className={`tab ${theme === 'dark' ? 'active' : ''}`} onClick={() => { document.documentElement.setAttribute('data-theme', 'dark'); update('app', 'theme', 'dark'); }}>{t('settings.dark')}</button>
            </div>
          </div>
          <div className="input-group">
            <label className="input-label">{t('settings.output_dir')}</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="input" value={settings.app.output_dir} onChange={e => update('app', 'output_dir', e.target.value)} />
              <button type="button" className="btn btn-secondary btn-sm" onClick={async (e) => {
                e.preventDefault();
                try {
                  const dir = await window.electronAPI.selectDirectory();
                  if (dir) update('app', 'output_dir', dir);
                } catch(e) {}
              }}>{t('settings.browse')}</button>
            </div>
          </div>
        </>
      );



      default: return null;
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">{t('settings.title')}</h3>
          <button className="btn btn-ghost btn-icon" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        <div className="modal-body">
          <div className="modal-sidebar">
            {TABS.map(tb => (
              <button key={tb} className={`tab ${tab === tb ? 'active' : ''}`} onClick={() => setTab(tb)}>
                {t(`settings.${tb}`)}
              </button>
            ))}
          </div>
          <div className="modal-content">
            {renderTab()}
          </div>
        </div>
        <div className="modal-footer">
          {saved && <span style={{ color: 'var(--success)', fontSize: 13, marginRight: 'auto' }}>✓ {t('settings.saved')}</span>}
          <button className="btn btn-secondary" onClick={onClose}>{t('settings.cancel')}</button>
          <button className="btn btn-primary" onClick={handleSave}>{t('settings.save')}</button>
        </div>
      </div>
    </div>
  );
}
