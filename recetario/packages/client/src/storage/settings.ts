/**
 * Ajustes del dispositivo (D19): la dirección del servidor de casa (CA-08.3, solo en el móvil) y
 * el idioma de la interfaz (CA-13.4). Son del dispositivo, no de la casa (R6): no van al servidor.
 */
import { LANGUAGES, type Language } from '../i18n/index.ts';
import type { KeyValueStorage } from './device.ts';

export const SETTINGS_KEYS = {
  serverUrl: 'recetario.serverUrl',
  language: 'recetario.language',
} as const;

/**
 * Idioma por defecto según los idiomas del sistema, en su orden de preferencia (CA-13.1): inglés
 * si el primero es inglés, español en cualquier otro caso.
 */
export function defaultLanguage(systemLanguages: readonly (string | null | undefined)[]): Language {
  const first = systemLanguages.find((tag): tag is string => typeof tag === 'string' && tag !== '');
  return first?.toLowerCase().split(/[-_]/)[0] === 'en' ? 'en' : 'es';
}

const isLanguage = (value: unknown): value is Language =>
  LANGUAGES.includes(value as Language);

async function read(storage: KeyValueStorage, key: string): Promise<string | null> {
  try {
    return await storage.getItem(key);
  } catch {
    return null;
  }
}

async function write(storage: KeyValueStorage, key: string, value: string | null): Promise<void> {
  try {
    if (value === null) await storage.removeItem(key);
    else await storage.setItem(key, value);
  } catch {
    // Si no se puede guardar, el ajuste dura lo que dure la app abierta.
  }
}

export function createSettingsStore(storage: KeyValueStorage) {
  return {
    loadServerUrl: () => read(storage, SETTINGS_KEYS.serverUrl),
    saveServerUrl: (origin: string | null) => write(storage, SETTINGS_KEYS.serverUrl, origin),
    /** Idioma elegido en este dispositivo, o `null` si aún no se ha elegido (CA-13.1). */
    async loadLanguage(): Promise<Language | null> {
      const value = await read(storage, SETTINGS_KEYS.language);
      return isLanguage(value) ? value : null;
    },
    saveLanguage: (language: Language) => write(storage, SETTINGS_KEYS.language, language),
  };
}

export type SettingsStore = ReturnType<typeof createSettingsStore>;
