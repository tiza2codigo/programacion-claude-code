/** Vuelve a poner las APIs web de Node que guarda `jest/environment.js` (solo en los tests). */
const saved = (globalThis as { __nodeWebGlobals?: Record<string, unknown> }).__nodeWebGlobals ?? {};

for (const [name, value] of Object.entries(saved)) {
  Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
}
