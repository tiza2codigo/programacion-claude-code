/**
 * Nevera confirmada de la sesión (R5, D7): ids de ingredientes del catálogo, solo en memoria.
 * No se guarda en el dispositivo ni en el servidor; viaja en las peticiones que la necesitan.
 * Se usa con `useSyncExternalStore`.
 */
export type FridgeStore = {
  get(): readonly string[];
  set(ids: readonly string[]): void;
  clear(): void;
  subscribe(listener: () => void): () => void;
};

const EMPTY: readonly string[] = Object.freeze([]);

export function createFridgeStore(): FridgeStore {
  let ids = EMPTY;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());
  return {
    get: () => ids,
    set(next) {
      ids = Object.freeze([...new Set(next)]);
      emit();
    },
    clear() {
      ids = EMPTY;
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
