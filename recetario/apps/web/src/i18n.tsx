/**
 * Idioma de la interfaz en la web. Los textos salen de `@recetario/client` (D19).
 * El idioma por defecto según el dispositivo y su guardado (CA-13.1, CA-13.4) llegan con C1 y W4.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  translate,
  translatePlural,
  type Language,
  type MessageKey,
  type MessageParams,
  type PluralKey,
} from '@recetario/client';

type I18n = {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: MessageKey, params?: MessageParams) => string;
  tp: (key: PluralKey, count: number, params?: MessageParams) => string;
};

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({
  initialLanguage = 'es',
  children,
}: {
  initialLanguage?: Language;
  children: ReactNode;
}) {
  const [language, setLanguage] = useState<Language>(initialLanguage);
  const value = useMemo<I18n>(
    () => ({
      language,
      setLanguage,
      t: (key, params) => translate(language, key, params),
      tp: (key, count, params) => translatePlural(language, key, count, params),
    }),
    [language],
  );
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n(): I18n {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n() necesita un <I18nProvider>.');
  return context;
}
