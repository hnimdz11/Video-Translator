import React, { useRef, useEffect } from 'react';

export default function ActivityLog({ logs, t }) {
  const containerRef = useRef(null);

  // Auto-scroll to bottom
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [logs]);

  if (!logs || logs.length === 0) return null;

  return (
    <div style={{
      width: '100%',
      maxHeight: 300,
      backgroundColor: 'var(--bg-secondary)',
      borderTop: '1px solid var(--border)',
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      marginTop: 'auto'
    }}>
      <div style={{
        padding: '8px 16px',
        backgroundColor: 'var(--border)',
        fontSize: 12,
        fontWeight: 600,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        display: 'flex',
        alignItems: 'center',
        gap: 8
      }}>
        <div style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: 'var(--success)', animation: 'pulse 2s infinite' }}></div>
        Hoạt động (Activity Log)
      </div>
      
      <div ref={containerRef} style={{
        padding: 12,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        flex: 1
      }}>
        {logs.map((log, i) => (
          <div key={i} style={{ fontSize: 13, lineHeight: 1.4 }}>
            <span style={{ color: 'var(--accent)', marginRight: 6 }}>[{new Date(log.timestamp).toLocaleTimeString()}]</span>
            <span style={{ color: log.stage === 'error' ? 'var(--error)' : 'var(--text)' }}>
              {log.message}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
