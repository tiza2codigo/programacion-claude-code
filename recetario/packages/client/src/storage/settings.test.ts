import { describe, expect, it } from 'vitest';
import { memoryStorage } from './device.ts';
import { SETTINGS_KEYS, createSettingsStore, defaultLanguage } from './settings.ts';

describe('device settings', () => {
  it('CA-08.3: the server address stays saved for the next time the app opens', async () => {
    const storage = memoryStorage();
    await createSettingsStore(storage).saveServerUrl('http://localhost:8080');
    // Otra apertura de la app: un almacén nuevo sobre el mismo dispositivo.
    await expect(createSettingsStore(storage).loadServerUrl()).resolves.toBe(
      'http://localhost:8080',
    );
    expect(storage.entries()).toEqual({ [SETTINGS_KEYS.serverUrl]: 'http://localhost:8080' });
  });

  it('CA-13.4: the chosen language stays on this device', async () => {
    const storage = memoryStorage();
    const settings = createSettingsStore(storage);
    await expect(settings.loadLanguage()).resolves.toBeNull();
    await settings.saveLanguage('en');
    await expect(createSettingsStore(storage).loadLanguage()).resolves.toBe('en');
    // Otro dispositivo de la casa tiene su propio almacén y no cambia.
    await expect(createSettingsStore(memoryStorage()).loadLanguage()).resolves.toBeNull();
  });

  it('CA-13.4: ignores a saved value that is not a language of the interface', async () => {
    const storage = memoryStorage();
    storage.setItem(SETTINGS_KEYS.language, 'fr');
    await expect(createSettingsStore(storage).loadLanguage()).resolves.toBeNull();
  });

  it('CA-13.1: English if the device is in English, Spanish otherwise', () => {
    expect(defaultLanguage(['en-GB', 'es-ES'])).toBe('en');
    expect(defaultLanguage(['en'])).toBe('en');
    expect(defaultLanguage(['EN_us'])).toBe('en');
    expect(defaultLanguage(['es-ES', 'en-US'])).toBe('es');
    expect(defaultLanguage(['fr-FR'])).toBe('es');
    expect(defaultLanguage([null, 'en-US'])).toBe('en');
    expect(defaultLanguage([])).toBe('es');
  });
});
