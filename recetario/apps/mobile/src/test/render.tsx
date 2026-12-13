/**
 * Arranca la app móvil entera (las rutas de `app/`) como al abrirla en el dispositivo, con lo
 * que haya guardado en AsyncStorage. La dirección del servidor de casa en los tests es
 * `http://localhost:8080` (D21).
 */
import path from 'node:path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderRouter } from 'expo-router/testing-library';
import {
  SETTINGS_KEYS,
  STORAGE_KEYS,
  type Language,
  type Plan,
  type ShoppingList,
} from '@recetario/client';

export const BASE_URL = 'http://localhost:8080';

const APP_DIR = path.resolve(__dirname, '../../app');

export type DeviceState = {
  /** `null`: el móvil aún no tiene dirección del servidor (CA-08.1). */
  serverUrl?: string | null;
  /** `null`: no se ha elegido idioma en este dispositivo (CA-13.1). */
  language?: Language | null;
  lastPlan?: Plan;
  lastShoppingList?: ShoppingList;
};

/** Deja el dispositivo como si la app ya se hubiera usado así. */
export async function prepareDevice({
  serverUrl = BASE_URL,
  language = 'es',
  lastPlan,
  lastShoppingList,
}: DeviceState = {}) {
  await AsyncStorage.clear();
  if (serverUrl) await AsyncStorage.setItem(SETTINGS_KEYS.serverUrl, serverUrl);
  if (language) await AsyncStorage.setItem(SETTINGS_KEYS.language, language);
  if (lastPlan) await AsyncStorage.setItem(STORAGE_KEYS.lastPlan, JSON.stringify(lastPlan));
  if (lastShoppingList) {
    await AsyncStorage.setItem(STORAGE_KEYS.lastShoppingList, JSON.stringify(lastShoppingList));
  }
}

let opened: Awaited<ReturnType<typeof renderRouter>> | null = null;

/**
 * Abre la app en `url` con el dispositivo en el estado `device`. Si ya había una abierta en el
 * test, primero la cierra; con `'as-left'`, el dispositivo se queda con lo que guardó la app:
 * es «cerrar y volver a abrir la app» (CA-08.3, CA-13.4).
 */
export async function renderApp(url = '/', device: DeviceState | 'as-left' = {}) {
  if (opened) {
    await opened.unmount();
    opened = null;
  }
  if (device !== 'as-left') await prepareDevice(device);
  opened = await renderRouter(APP_DIR, { initialUrl: url });
  return opened;
}

afterEach(() => {
  // La limpieza de Testing Library ya la desmonta.
  opened = null;
});

/** Lo que hay guardado en el dispositivo. */
export async function deviceEntries(): Promise<Record<string, string | null>> {
  const keys = await AsyncStorage.getAllKeys();
  return Object.fromEntries(await AsyncStorage.multiGet(keys));
}
