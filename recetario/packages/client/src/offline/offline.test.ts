import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiError, createApiClient } from '../api/client.ts';
import type { ShoppingList } from '../api/types.ts';
import { examplePlan } from '../mocks/fixtures.ts';
import { handlers } from '../mocks/handlers.ts';
import { createFridgeStore } from '../session/fridge.ts';
import { STORAGE_KEYS, createDeviceStore, memoryStorage } from '../storage/device.ts';
import { fetchPlan, fetchShoppingList } from './index.ts';

const BASE = 'http://localhost:8080';
const server = setupServer(...handlers);
const api = createApiClient({ baseUrl: BASE });

const list: ShoppingList = {
  groups: [
    {
      category: 'produce',
      name: 'Frutas y verduras',
      aisle_order: 1,
      items: [{ ingredient_id: 'carrot', name: 'zanahoria', quantity: 523.333, unit: 'g' }],
    },
  ],
  removed_by_fridge: 0,
};

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const offline = (method: 'get' | 'post', path: string) =>
  server.use(http[method](`*${path}`, () => HttpResponse.error()));

describe('offline cache', () => {
  it('CA-05.3: keeps the last plan and returns it read-only when the server is unreachable', async () => {
    const device = createDeviceStore(memoryStorage());
    expect(await fetchPlan(api, device)).toEqual({ plan: examplePlan, offline: false });

    offline('get', '/api/plan');
    expect(await fetchPlan(api, device)).toEqual({ plan: examplePlan, offline: true });
  });

  it('CA-05.3: without a saved plan, the network error is not hidden', async () => {
    offline('get', '/api/plan');
    await expect(fetchPlan(api, createDeviceStore(memoryStorage()))).rejects.toThrow(
      'No se llega al servidor de casa',
    );
  });

  it('CA-05.1: a household without a plan is not an error', async () => {
    server.use(
      http.get('*/api/plan', () =>
        HttpResponse.json({ detail: { code: 'plan_not_found' } }, { status: 404 }),
      ),
    );
    expect(await fetchPlan(api, createDeviceStore(memoryStorage()))).toEqual({
      plan: null,
      offline: false,
    });
  });

  it('CA-06.8: keeps the last shopping list and returns it when the server is unreachable', async () => {
    const device = createDeviceStore(memoryStorage());
    server.use(http.post('*/api/shopping-list', () => HttpResponse.json(list)));
    expect(await fetchShoppingList(api, device, [])).toEqual({ list, offline: false });

    offline('post', '/api/shopping-list');
    expect(await fetchShoppingList(api, device, [])).toEqual({ list, offline: true });
  });

  it('CA-06.8: a server error is not treated as offline', async () => {
    const device = createDeviceStore(memoryStorage());
    await device.saveLastShoppingList(list);
    server.use(http.post('*/api/shopping-list', () => HttpResponse.json({}, { status: 500 })));
    await expect(fetchShoppingList(api, device, [])).rejects.toBeInstanceOf(ApiError);
  });

  it('R5: the fridge travels in the request and is never written to the device', async () => {
    const storage = memoryStorage();
    const fridge = createFridgeStore();
    fridge.set(['egg', 'tomato', 'egg']);
    expect(fridge.get()).toEqual(['egg', 'tomato']);

    let sent: unknown;
    server.use(
      http.post('*/api/shopping-list', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(list);
      }),
    );
    await fetchShoppingList(api, createDeviceStore(storage), fridge.get());
    expect(sent).toEqual({ fridge: ['egg', 'tomato'] });
    expect(Object.keys(storage.entries())).toEqual([STORAGE_KEYS.lastShoppingList]);
    expect(JSON.stringify(storage.entries())).not.toContain('tomato');
  });
});

describe('api client', () => {
  it('CA-01.3: sends every tag and the maximum time as query parameters', async () => {
    let url: URL | undefined;
    server.use(
      http.get('*/api/recipes', ({ request }) => {
        url = new URL(request.url);
        return HttpResponse.json({ recipes: [] });
      }),
    );
    await api.listRecipes({ q: ' arroz ', tags: ['vegan', 'gluten-free'], maxMinutes: 30 });
    expect(url?.searchParams.get('q')).toBe('arroz');
    expect(url?.searchParams.getAll('tags')).toEqual(['vegan', 'gluten-free']);
    expect(url?.searchParams.get('max_minutes')).toBe('30');
  });

  it('CA-03.5: exposes the error code and body of the API', async () => {
    server.use(
      http.post('*/api/plan', () =>
        HttpResponse.json(
          { detail: { code: 'not_enough_recipes', available: 6, needed: 14 } },
          { status: 422 },
        ),
      ),
    );
    const error = await api.createPlan({ servings: 2, replace: false }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('not_enough_recipes');
  });
});
