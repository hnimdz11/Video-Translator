import React, { useState, useCallback } from 'react';
import { useTheme } from './hooks/useTheme';
import { useI18n } from './hooks/useI18n';
import { useWebSocket } from './hooks/useWebSocket';
import VideoInput from './components/VideoInput';
import TranscriptionPanel from './components/TranscriptionPanel';
import TranslationPanel from './components/TranslationPanel';
import TTSPanel from './components/TTSPanel';
import GeneratePanel from './components/GeneratePanel';
import PreviewPanel from './components/PreviewPanel';
import SettingsModal from './components/SettingsModal';
import BatchPanel from './components/BatchPanel';
import DirectDubPanel from './components/DirectDubPanel';
import ActivityLog from './components/ActivityLog';

const STEPS = ['input', 'transcribe', 'translate', 'tts', 'generate', 'preview'];

const Icons = {
  video: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>,
  mic: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/></svg>,
  translate: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 8l6 6"/><path d="M4 14l6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>,
  speaker: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>,
  wand: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 4V2"/><path d="M15 16v-2"/><path d="M8 9h2"/><path d="M20 9h2"/><path d="M17.8 11.8 19 13"/><path d="M15 9h0"/><path d="M17.8 6.2 19 5"/><path d="m3 21 9-9"/><path d="M12.2 6.2 11 5"/></svg>,
  play: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>,
  settings: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>,
  sun: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>,
  moon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>,
  check: <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>,
  batch: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path d="M14 9h4"/><path d="M14 15h4"/></svg>,
  dubbing: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v4"/><path d="M8 23h8"/></svg>,
};

const stepIcons = [Icons.video, Icons.mic, Icons.translate, Icons.speaker, Icons.wand, Icons.play];

export default function App() {
  const { theme, toggle: toggleTheme } = useTheme('dark');
  const { t, lang, setLang } = useI18n('en');
  const [step, setStep] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [completedSteps, setCompletedSteps] = useState(new Set());
  const [progress, setProgress] = useState({ stage: '', progress: 0, message: '' });

  // Shared state
  const [videoInfo, setVideoInfo] = useState(null);
  const [segments, setSegments] = useState([]);
  const [detectedLang, setDetectedLang] = useState('');
  const [translatedSegments, setTranslatedSegments] = useState([]);
  const [targetLang, setTargetLang] = useState('vi');
  const [ttsSegments, setTtsSegments] = useState([]);
  const [outputPath, setOutputPath] = useState('');
  const [lastWsMessage, setLastWsMessage] = useState(null);
  const [logs, setLogs] = useState([]);

  const onWsMessage = useCallback((msg) => {
    setLastWsMessage(msg);
    if (msg.stage) {
      setProgress({ stage: msg.stage, progress: msg.progress, message: msg.message });
      setLogs(prev => [...prev, { timestamp: Date.now(), stage: msg.stage, message: msg.message }].slice(-100));
    }
  }, []);

  useWebSocket(onWsMessage);

  const completeStep = (idx) => {
    setCompletedSteps(prev => new Set([...prev, idx]));
    if (idx < STEPS.length - 1) setStep(idx + 1);
  };

  const renderStep = () => {
    switch (step) {
      case 0: return <VideoInput t={t} onComplete={(info) => { setVideoInfo(info); completeStep(0); }} progress={progress} />;
      case 1: return <TranscriptionPanel t={t} videoInfo={videoInfo} initialSegments={segments} onComplete={(segs, lang) => { setSegments(segs); setDetectedLang(lang); completeStep(1); }} progress={progress} />;
      case 2: return <TranslationPanel t={t} segments={segments} initialTranslated={translatedSegments} detectedLang={detectedLang} onComplete={(trans, tgtLang) => { setTranslatedSegments(trans); setTargetLang(tgtLang); completeStep(2); }} progress={progress} lastWsMessage={lastWsMessage} />;
      case 3: return <TTSPanel t={t} videoInfo={videoInfo} translatedSegments={translatedSegments} targetLang={targetLang} onComplete={(tts) => { setTtsSegments(tts); completeStep(3); }} progress={progress} lastWsMessage={lastWsMessage} />;
      case 4: return <GeneratePanel t={t} videoInfo={videoInfo} translatedSegments={translatedSegments} ttsSegments={ttsSegments} targetLang={targetLang} onComplete={(out) => { setOutputPath(out); completeStep(4); }} progress={progress} />;
      case 5: return <PreviewPanel t={t} outputPath={outputPath} videoInfo={videoInfo} />;
      case 'batch': return <BatchPanel t={t} lastWsMessage={lastWsMessage} />;
      case 'directdub': return <DirectDubPanel t={t} progress={progress} />;
      default: return null;
    }
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="sidebar-logo">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#6366f1"/><stop offset="100%" stopColor="#8b5cf6"/></linearGradient></defs><rect x="2" y="3" width="20" height="14" rx="3" stroke="url(#lg)" strokeWidth="2"/><path d="M8 21h8M12 17v4" stroke="url(#lg)" strokeWidth="2"/><path d="M9 10l2 2 4-4" stroke="url(#lg)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
            {t('app_name')}
          </div>
        </div>

        <nav className="sidebar-nav">
          {STEPS.map((s, i) => (
            <button key={s} className={`nav-item ${step === i ? 'active' : ''} ${completedSteps.has(i) ? 'completed' : ''}`}
              onClick={() => (completedSteps.has(i) || i <= Math.max(...[...completedSteps, -1]) + 1) && setStep(i)}>
              <span className="nav-num">{completedSteps.has(i) ? Icons.check : i + 1}</span>
              {stepIcons[i]}
              {t(`nav.${s}`)}
            </button>
          ))}
          
          <div style={{ marginTop: 24, marginBottom: 8, padding: '0 16px', fontSize: 11, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--text-muted)', fontWeight: 600 }}>Mode</div>
          <button className={`nav-item ${step === 'batch' ? 'active' : ''}`} onClick={() => setStep('batch')}>
            {Icons.batch}
            {t('batch.title')}
          </button>
          <button className={`nav-item ${step === 'directdub' ? 'active' : ''}`} onClick={() => setStep('directdub')}>
            {Icons.dubbing}
            {t('direct_dub.title')}
          </button>
        </nav>
        
        <ActivityLog logs={logs} t={t} />

        <div className="sidebar-footer">
          <button className="btn btn-ghost" style={{ justifyContent: 'flex-start' }} onClick={() => setShowSettings(true)}>
            {Icons.settings} {t('settings.title')}
          </button>
          <div style={{ display: 'flex', gap: 4 }}>
            <button className="btn btn-ghost btn-sm" onClick={toggleTheme} title={t('settings.theme')}>
              {theme === 'dark' ? Icons.sun : Icons.moon}
            </button>
            <button className={`btn btn-ghost btn-sm ${lang === 'en' ? '' : 'active'}`} onClick={() => setLang(l => l === 'en' ? 'vi' : 'en')}
              style={{ fontSize: 12, fontWeight: 700 }}>
              {lang === 'en' ? '🇻🇳 VI' : '🇬🇧 EN'}
            </button>
          </div>
        </div>
      </aside>

      <div className="main-content">
        {step !== 'batch' && step !== 'directdub' && (
          <div className="pipeline">
            {STEPS.map((s, i) => (
              <React.Fragment key={s}>
                <div className={`pipeline-step ${step === i ? 'active' : ''} ${completedSteps.has(i) ? 'done' : ''}`}>
                  {completedSteps.has(i) ? Icons.check : null} {t(`nav.${s}`)}
                </div>
                {i < STEPS.length - 1 && <span className="pipeline-arrow">→</span>}
              </React.Fragment>
            ))}
          </div>
        )}

        {progress.progress > 0 && progress.progress < 1 && step !== 'batch' && step !== 'directdub' && (
          <div style={{ padding: '0 32px' }}>
            <div className="progress-bar-wrap">
              <div className="progress-bar-fill" style={{ width: `${progress.progress * 100}%` }} />
            </div>
            <div className="progress-stage">
              <span className="loading">●</span> {progress.message}
              <span className="progress-pct">{Math.round(progress.progress * 100)}%</span>
            </div>
          </div>
        )}

        <div className="content-area">
          {renderStep()}
        </div>
      </div>

      {showSettings && <SettingsModal t={t} lang={lang} setLang={setLang} theme={theme} onClose={() => setShowSettings(false)} />}
    </div>
  );
}
