/**
 * Lo que guarda el dispositivo (R6, D17): una copia del último plan y de la última lista de la
 * compra, para consultarlos sin conexión. La nevera nunca pasa por aquí (R5).
 *
 * El almacén es asíncrono para que valga igual con `localStorage` (web) y AsyncStorage (móvil).
 */
import type { Plan, ShoppingList } from '../api/types.ts';

export type KeyValueStorage = {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<void> | void;
  removeItem(key: string): Promise<void> | void;
};

export const STORAGE_KEYS = {
  lastPlan: 'recetario.lastPlan',
  lastShoppingList: 'recetario.lastShoppingList',
} as const;

/** Almacén en memoria, para tests y para cuando el dispositivo no deja guardar. */
export function memoryStorage(): KeyValueStorage & { entries(): Record<string, string> } {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    entries: () => Object.fromEntries(data),
  };
}

async function readJson<T>(storage: KeyValueStorage, key: string): Promise<T | null> {
  try {
    const raw = await storage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

async function writeJson(storage: KeyValueStorage, key: string, value: unknown): Promise<void> {
  try {
    await storage.setItem(key, JSON.stringify(value));
  } catch {
    // Si el dispositivo no deja guardar (cuota, modo privado), la app sigue funcionando en línea.
  }
}

export function createDeviceStore(storage: KeyValueStorage) {
  return {
    loadLastPlan: () => readJson<Plan>(storage, STORAGE_KEYS.lastPlan),
    saveLastPlan: (plan: Plan) => writeJson(storage, STORAGE_KEYS.lastPlan, plan),
    loadLastShoppingList: () => readJson<ShoppingList>(storage, STORAGE_KEYS.lastShoppingList),
    saveLastShoppingList: (list: ShoppingList) =>
      writeJson(storage, STORAGE_KEYS.lastShoppingList, list),
  };
}

export type DeviceStore = ReturnType<typeof createDeviceStore>;
