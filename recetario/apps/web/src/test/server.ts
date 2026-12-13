/** Servidor MSW con los mocks del contrato (TASKS.md, fase 2). Cada test fija lo que calcula. */
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { handlers } from '@recetario/client/mocks';

export const server = setupServer(...handlers);

/** Simula que no se llega al servidor de casa en una ruta (CA-05.3, CA-06.8). */
export function unreachable(method: 'get' | 'post', path: string) {
  server.use(http[method](`*${path}`, () => HttpResponse.error()));
}
