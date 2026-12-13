/**
 * Idioma de la interfaz en el móvil. Los textos salen de `@recetario/client` (D19); el idioma lo
 * guarda `AppProvider` en el dispositivo (CA-13.4).
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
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
  language,
  onChangeLanguage,
  children,
}: {
  language: Language;
  onChangeLanguage: (language: Language) => void;
  children: ReactNode;
}) {
  const value = useMemo<I18n>(
    () => ({
      language,
      setLanguage: onChangeLanguage,
      t: (key, params) => translate(language, key, params),
      tp: (key, count, params) => translatePlural(language, key, count, params),
    }),
    [language, onChangeLanguage],
  );
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n(): I18n {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n() necesita un <I18nProvider>.');
  return context;
}
