import { useState, useCallback } from 'react';
import en from '../i18n/en.json';
import vi from '../i18n/vi.json';

const locales = { en, vi };

export function useI18n(initialLang = 'en') {
  const [lang, setLang] = useState(initialLang);
  const t = useCallback((key) => {
    const keys = key.split('.');
    let val = locales[lang];
    for (const k of keys) {
      val = val?.[k];
      if (val === undefined) {
        // Fallback to English
        let fb = locales.en;
        for (const fk of keys) fb = fb?.[fk];
        return fb || key;
      }
    }
    return val;
  }, [lang]);
  return { t, lang, setLang };
}
