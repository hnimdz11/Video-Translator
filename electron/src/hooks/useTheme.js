import { useState, useEffect } from 'react';

export function useTheme(initial = 'dark') {
  const [theme, setTheme] = useState(() => localStorage.getItem('vt-theme') || initial);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('vt-theme', theme);
  }, [theme]);

  const toggle = () => setTheme(t => t === 'dark' ? 'light' : 'dark');
  return { theme, setTheme, toggle };
}
