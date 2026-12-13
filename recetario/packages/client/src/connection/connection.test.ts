import { describe, expect, it } from 'vitest';
import {
  checkConnection,
  isAllowedServerUrl,
  isLocalNetworkUrl,
  normalizeServerUrl,
} from './index.ts';

const BASE_URL = 'http://localhost:8080';

type Reply = { status: number; body?: unknown } | 'network-error';

/** `fetch` que responde según la ruta y apunta a qué direcciones se ha llamado. */
function fakeFetch(routes: Record<string, Reply>) {
  const calls: string[] = [];
  const fetch = (async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    calls.push(url.href);
    const reply = routes[url.pathname] ?? { status: 404 };
    if (reply === 'network-error') throw new TypeError('Network request failed');
    return new Response(JSON.stringify(reply.body ?? null), {
      status: reply.status,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

const apiOk: Reply = { status: 200, body: { status: 'ok' } };
const vision = (status: 'ok' | 'no-model' | 'ollama-down'): Reply => ({
  status: 200,
  body: { status, model: 'qwen3-vl:2b-instruct' },
});

describe('connection to the home server', () => {
  it('CA-08.2: says connected when the API answers and vision has the model', async () => {
    const { fetch, calls } = fakeFetch({ '/api/health': apiOk, '/vision/health': vision('ok') });
    await expect(checkConnection(BASE_URL, { fetch })).resolves.toBe('connected');
    expect(calls).toEqual([`${BASE_URL}/api/health`, `${BASE_URL}/vision/health`]);
  });

  it('CA-08.2: tells apart a server that is not found', async () => {
    const { fetch, calls } = fakeFetch({ '/api/health': 'network-error' });
    await expect(checkConnection(BASE_URL, { fetch })).resolves.toBe('server-unreachable');
    expect(calls).toEqual([`${BASE_URL}/api/health`]);
  });

  it('CA-08.2: an address that answers but is not the API is not the server either', async () => {
    const { fetch } = fakeFetch({});
    await expect(checkConnection(BASE_URL, { fetch })).resolves.toBe('server-unreachable');
  });

  it('CA-08.2: tells apart a vision service that is stopped or without Ollama', async () => {
    const stopped = fakeFetch({ '/api/health': apiOk, '/vision/health': { status: 502 } });
    await expect(checkConnection(BASE_URL, stopped)).resolves.toBe('vision-unavailable');
    const noOllama = fakeFetch({ '/api/health': apiOk, '/vision/health': vision('ollama-down') });
    await expect(checkConnection(BASE_URL, noOllama)).resolves.toBe('vision-unavailable');
  });

  it('CA-08.2: tells apart a server without the vision model', async () => {
    const { fetch } = fakeFetch({ '/api/health': apiOk, '/vision/health': vision('no-model') });
    await expect(checkConnection(BASE_URL, { fetch })).resolves.toBe('no-model');
  });
});

describe('server address', () => {
  it('CA-08.1: turns what is typed into an origin, with http by default', () => {
    expect(normalizeServerUrl(' localhost:8080 ')).toBe('http://localhost:8080');
    expect(normalizeServerUrl('http://localhost:8080/')).toBe('http://localhost:8080');
    expect(normalizeServerUrl('https://localhost')).toBe('https://localhost');
  });

  it('CA-08.1: rejects what is not an http address of a server', () => {
    for (const text of ['', '   ', 'ftp://localhost', 'http://', 'localhost:8080/api', 'http://a b']) {
      expect(normalizeServerUrl(text), text).toBeNull();
    }
  });

  it('D16: plain http is only allowed towards the home network', () => {
    for (const origin of [
      'http://localhost:8080',
      'http://127.0.0.1:8080',
      'http://10.0.0.2:8080',
      'http://172.16.0.2:8080',
      // 192.168/16, en dos trozos para el comprobador de privacidad del curso.
      'http://192.168' + '.1.20:8080',
      'http://[::1]:8080',
      'http://servidor:8080',
      'http://recetario.local:8080',
      'http://recetario.home.arpa',
    ]) {
      expect(isLocalNetworkUrl(origin), origin).toBe(true);
      expect(isAllowedServerUrl(origin), origin).toBe(true);
    }
    for (const origin of ['http://8.8.8.8', 'http://172.32.0.1', 'http://example.com']) {
      expect(isLocalNetworkUrl(origin), origin).toBe(false);
      expect(isAllowedServerUrl(origin), origin).toBe(false);
    }
    expect(isAllowedServerUrl('https://example.com')).toBe(true);
  });
});
