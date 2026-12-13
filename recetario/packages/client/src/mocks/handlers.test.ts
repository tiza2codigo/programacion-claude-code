import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Plan, RecipeDetail, RecipeList } from '../api/types.ts';
import { handlers } from './handlers.ts';

const BASE = 'http://localhost:8080';
const server = setupServer(...handlers);

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

describe('MSW mocks', () => {
  it('D21: the catalog mock serves the 120 recipes of data/', async () => {
    const body = (await (await fetch(`${BASE}/api/recipes`)).json()) as RecipeList;
    expect(body.recipes).toHaveLength(120);
  });

  it('D21: the recipe mock returns r034 as in data/', async () => {
    const response = await fetch(`${BASE}/api/recipes/r034`);
    const recipe = (await response.json()) as RecipeDetail;
    expect(recipe.title).toBe('Guiso de pollo');
    expect(recipe.recipe_servings).toBe(6);
    expect(recipe.ingredients.find((i) => i.ingredient_id === 'chicken')?.quantity).toBe(750);
    expect((await fetch(`${BASE}/api/recipes/r999`)).status).toBe(404);
  });

  it('D21: the plan mock is the example plan of data/meal_plan.json', async () => {
    const plan = (await (await fetch(`${BASE}/api/plan`)).json()) as Plan;
    expect(plan.servings).toBe(2);
    expect(plan.days).toHaveLength(7);
    expect(plan.days[0]?.day).toBe('monday');
    expect(plan.days[0]?.lunch.title).toBe('Arroz con espinaca');
    expect(plan.days[0]?.dinner.title).toBe('Crema de champiñón');
  });

  it('D3: the mocks answer the computed routes with empty valid bodies', async () => {
    const post = (url: string, body: unknown) =>
      fetch(`${BASE}${url}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }).then((r) => r.json());
    expect(await post('/api/shopping-list', { fridge: [] })).toEqual({
      groups: [],
      removed_by_fridge: 0,
    });
    expect(await post('/api/matches', { fridge: ['egg'] })).toEqual({ possible: [], almost: [] });
    expect(await (await fetch(`${BASE}/api/health`)).json()).toEqual({ status: 'ok' });
  });
});
