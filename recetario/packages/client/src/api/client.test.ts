import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { handlers } from '../mocks/handlers.ts';
import { DETECT_TIMEOUT_MS, createApiClient } from './client.ts';

const BASE = 'http://localhost:8080';
const server = setupServer(...handlers);

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

/** Imagen generada en el test: solo la cabecera de un JPEG. */
const image = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });

describe('api client · fridge', () => {
  it('CA-09.1: sends the photo as multipart only to /vision/detect of the home server', async () => {
    const seen: { url: string; type: string | null; size: number }[] = [];
    server.use(
      http.post('*/vision/detect', async ({ request }) => {
        const file = (await request.formData()).get('image') as File;
        seen.push({ url: request.url, type: file.type, size: file.size });
        return HttpResponse.json({ names: ['tomate'] });
      }),
    );
    const api = createApiClient({ baseUrl: `${BASE}/` });
    expect(await api.detectIngredients(image())).toEqual({ names: ['tomate'] });
    expect(seen).toEqual([{ url: `${BASE}/vision/detect`, type: 'image/jpeg', size: 3 }]);
  });

  it('D13: the client waits for vision at most 60 s', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => AbortSignal.abort());
    const api = createApiClient({ baseUrl: BASE });
    await expect(api.detectIngredients(image())).rejects.toThrow();
    expect(timeout).toHaveBeenCalledWith(DETECT_TIMEOUT_MS);
    expect(DETECT_TIMEOUT_MS).toBe(60_000);
  });

  it('CA-11.3: asks the API for the matches of the fridge in the body (R5)', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post('*/api/matches', async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ possible: [], almost: [] });
      }),
    );
    const api = createApiClient({ baseUrl: BASE });
    await api.findMatches({ fridge: ['lettuce', 'tomato'] });
    expect(bodies).toEqual([{ fridge: ['lettuce', 'tomato'] }]);
  });

  it('CA-10.2: asks the API for the catalog ingredients whose name contains the text', async () => {
    const urls: string[] = [];
    server.use(
      http.get('*/api/ingredients', ({ request }) => {
        urls.push(request.url);
        return HttpResponse.json({ ingredients: [] });
      }),
    );
    const api = createApiClient({ baseUrl: BASE });
    expect(await api.searchIngredients('  cala ')).toEqual({ ingredients: [] });
    expect(urls).toEqual([`${BASE}/api/ingredients?q=cala`]);
  });
});
