import { describe, expect, it } from 'vitest';
import { deploymentFor } from './deployment.ts';

const ORIGIN = 'http://localhost:8080';
const API = 'http://localhost:8000';

describe('deploymentFor (D22)', () => {
  it('D22: on the home server, talks to its own origin and offers the photo (D14, CA-08.1)', () => {
    expect(deploymentFor('production', undefined, ORIGIN)).toEqual({
      apiBaseUrl: ORIGIN,
      vision: true,
      hashRouter: false,
    });
    expect(deploymentFor('development', '', ORIGIN).apiBaseUrl).toBe(ORIGIN);
  });

  it('D22: the published version talks to VITE_API_URL, without vision and with # routes', () => {
    expect(deploymentFor('pages', API, ORIGIN)).toEqual({
      apiBaseUrl: API,
      vision: false,
      hashRouter: true,
    });
  });

  it('D22: the published version cannot be built without the API address', () => {
    expect(() => deploymentFor('pages', undefined, ORIGIN)).toThrow('VITE_API_URL');
    expect(() => deploymentFor('pages', '', ORIGIN)).toThrow('VITE_API_URL');
  });
});
