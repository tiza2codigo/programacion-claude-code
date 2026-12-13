/**
 * Mocks del contrato para las pantallas (TASKS.md, fase 2), como en la web, pero sin sockets: en
 * los tests del móvil, `fetch` pide la respuesta directamente a los handlers de MSW
 * (`getResponse`). Interceptar el `fetch` de Node a nivel de conexión no funciona con los
 * temporizadores falsos que activa `renderRouter`: las conexiones de un test se quedaban a medias
 * y las peticiones del siguiente salían de verdad a la red.
 *
 * `server` solo guarda los handlers (`server.use`, `server.resetHandlers`); no escucha la red.
 */
import { getResponse, http, HttpResponse, type RequestHandler } from 'msw';
import { setupServer } from 'msw/node';
import { handlers } from '@recetario/client/mocks';

export const server = setupServer(...handlers);

const listeners = new Set<(request: Request) => void>();
const unhandled: string[] = [];

/** Apunta la dirección de cada petición que sale del dispositivo desde ahora (RNF-1). */
export function recordRequests(): string[] {
  const urls: string[] = [];
  listeners.add((request) => urls.push(request.url));
  return urls;
}

export const mockFetch: typeof fetch = async (input, init) => {
  const request = new Request(input, init);
  for (const listener of listeners) listener(request);
  const response = await getResponse(server.listHandlers() as RequestHandler[], request.clone());
  if (!response) {
    unhandled.push(`${request.method} ${request.url}`);
    throw new TypeError(`Petición sin mock: ${request.method} ${request.url}`);
  }
  // `HttpResponse.error()`: un fallo de red, como cuando no se llega al servidor de casa.
  if (response.type === 'error') throw new TypeError('Network request failed');
  return response;
};

/** Después de cada test: sin peticiones sin mock y sin registros que pasen al siguiente. */
export function resetRequests() {
  listeners.clear();
  const missing = unhandled.splice(0);
  if (missing.length > 0) throw new Error(`Peticiones sin mock:\n${missing.join('\n')}`);
}

/** Simula que no se llega al servidor de casa en una ruta (CA-05.3, CA-06.8). */
export function unreachable(method: 'get' | 'post', path: string) {
  server.use(http[method](`*${path}`, () => HttpResponse.error()));
}
