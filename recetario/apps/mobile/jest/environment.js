/**
 * Entorno de Jest del móvil: el de jest-expo, guardando antes las APIs web de Node (`fetch`,
 * `Response`, `FormData`…). Los polyfills que instalan React Native y Expo en los tests no
 * entienden los streams con los que responde MSW; `src/test/web-globals.ts` vuelve a poner las de
 * Node antes de cargar MSW, como en los tests de la web.
 */
const ExpoEnvironment = require('jest-expo/src/preset/nativeEnvironment.js');

const WEB_GLOBALS = [
  'fetch',
  'Request',
  'Response',
  'Headers',
  'FormData',
  'Blob',
  'File',
  'ReadableStream',
  'WritableStream',
  'TransformStream',
  'TextEncoder',
  'TextDecoder',
  'URL',
  'URLSearchParams',
  'AbortController',
  'AbortSignal',
  'Event',
  'EventTarget',
  'MessageChannel',
  'BroadcastChannel',
  'WebSocket',
];

class MobileEnvironment extends ExpoEnvironment {
  constructor(config, context) {
    super(config, context);
    const saved = {};
    for (const name of WEB_GLOBALS) {
      if (name in globalThis) saved[name] = globalThis[name];
    }
    this.global.__nodeWebGlobals = saved;
  }
}

module.exports = MobileEnvironment;
