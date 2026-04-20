import { useState, useEffect, useRef, useCallback } from 'react';

export function useWebSocket(onMessage) {
  const wsRef = useRef(null);
  const [connected, setConnected] = useState(false);

  const connect = useCallback(() => {
    try {
      const ws = new WebSocket('ws://127.0.0.1:8765/ws');
      ws.onopen = () => setConnected(true);
      ws.onmessage = (e) => {
        try { onMessage?.(JSON.parse(e.data)); } catch {}
      };
      ws.onclose = () => {
        setConnected(false);
        setTimeout(connect, 3000);
      };
      ws.onerror = () => {};
      wsRef.current = ws;
    } catch {}
  }, [onMessage]);

  useEffect(() => {
    connect();
    return () => wsRef.current?.close();
  }, [connect]);

  return { connected };
}
