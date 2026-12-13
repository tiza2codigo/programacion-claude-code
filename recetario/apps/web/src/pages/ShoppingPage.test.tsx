import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEYS,
  createFridgeStore,
  memoryStorage,
  type Candidates,
  type Plan,
  type ShoppingList,
  type ShoppingListRequest,
} from '@recetario/client';
import { examplePlan, recipes } from '@recetario/client/mocks/fixtures';
import { exampleShoppingList, shoppingListWithFridge } from '../test/data.ts';
import { renderApp } from '../test/render.tsx';
import { server, unreachable } from '../test/server.ts';

/** Responde a la lista de la compra con `respond` y registra los cuerpos enviados. */
function serveShoppingList(respond: (body: ShoppingListRequest, call: number) => ShoppingList) {
  const bodies: ShoppingListRequest[] = [];
  server.use(
    http.post('*/api/shopping-list', async ({ request }) => {
      const body = (await request.json()) as ShoppingListRequest;
      bodies.push(body);
      return HttpResponse.json(respond(body, bodies.length));
    }),
  );
  return bodies;
}

const groupHeadings = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
const items = (group: string) =>
  within(screen.getByRole('region', { name: group }))
    .getAllByRole('listitem')
    .map((li) => li.textContent);
const item = (group: string, name: string) =>
  items(group).find((text) => text?.startsWith(`${name} `));

describe('ShoppingPage', () => {
  it('CA-06.5: shows the groups in aisle order and the items in the order of the API', async () => {
    serveShoppingList(() => exampleShoppingList);
    renderApp('es', '/shopping');
    await screen.findByRole('region', { name: 'Frutas y verduras' });
    expect(groupHeadings()).toEqual([
      'Frutas y verduras',
      'Carnicería',
      'Pescadería',
      'Lácteos y huevos',
      'Despensa',
    ]);
    expect(screen.queryByRole('heading', { name: 'Panadería' })).not.toBeInTheDocument();
    expect(items('Carnicería')).toEqual(['jamón cocido 73,3 g', 'pollo 250 g', 'ternera 250 g']);
  });

  it('CA-06.3: shows the quantities with one decimal and the units in Spanish', async () => {
    serveShoppingList(() => exampleShoppingList);
    renderApp('es', '/shopping');
    await screen.findByRole('region', { name: 'Frutas y verduras' });
    expect(item('Frutas y verduras', 'zanahoria')).toBe('zanahoria 523,3 g');
    expect(item('Frutas y verduras', 'limón')).toBe('limón 1 ud.');
    expect(item('Frutas y verduras', 'patata')).toBe('patata 1350 g');
    expect(item('Despensa', 'vinagre')).toBe('vinagre 1 cda.');
    expect(item('Despensa', 'caldo de verduras')).toBe('caldo de verduras 2800 ml');
  });

  it('CA-13.3: in English shows 523.3 g, 1 pc and «Fruit and vegetables»', async () => {
    serveShoppingList(() => exampleShoppingList);
    renderApp('en', '/shopping');
    await screen.findByRole('region', { name: 'Fruit and vegetables' });
    expect(groupHeadings()).toEqual([
      'Fruit and vegetables',
      'Butcher',
      'Fishmonger',
      'Dairy and eggs',
      'Pantry',
    ]);
    expect(item('Fruit and vegetables', 'zanahoria')).toBe('zanahoria 523.3 g');
    expect(item('Fruit and vegetables', 'limón')).toBe('limón 1 pc');
    expect(item('Pantry', 'vinagre')).toBe('vinagre 1 tbsp');
  });

  it('CA-07.2: without a confirmed fridge sends it empty and shows no removed counter', async () => {
    const bodies = serveShoppingList(() => exampleShoppingList);
    renderApp('es', '/shopping');
    await screen.findByRole('region', { name: 'Lácteos y huevos' });
    expect(bodies).toEqual([{ fridge: [] }]);
    expect(screen.queryByText(/quitados? por estar en la nevera/)).not.toBeInTheDocument();
  });

  it('CA-07.1: sends the session fridge and shows the list without its ingredients', async () => {
    const bodies = serveShoppingList((body) =>
      body.fridge?.length ? shoppingListWithFridge : exampleShoppingList,
    );
    const fridge = createFridgeStore();
    fridge.set(['egg', 'tomato']);
    renderApp('es', '/shopping', { fridge });
    await screen.findByRole('region', { name: 'Frutas y verduras' });
    expect(bodies).toEqual([{ fridge: ['egg', 'tomato'] }]);
    expect(screen.queryByText(/^huevo/)).not.toBeInTheDocument();
    expect(item('Frutas y verduras', 'tomate')).toBeUndefined();
  });

  it('CA-07.3: says how many ingredients were removed because they are in the fridge', async () => {
    serveShoppingList(() => shoppingListWithFridge);
    const fridge = createFridgeStore();
    fridge.set(['egg', 'tomato']);
    renderApp('es', '/shopping', { fridge });
    expect(
      await screen.findByText('2 ingredientes quitados por estar en la nevera'),
    ).toBeInTheDocument();
  });

  it('CA-07.3: shows the counter in English, in singular', async () => {
    serveShoppingList(() => ({ ...shoppingListWithFridge, removed_by_fridge: 1 }));
    renderApp('en', '/shopping');
    expect(
      await screen.findByText('1 ingredient removed because it is in the fridge'),
    ).toBeInTheDocument();
  });

  it('CA-06.6: recalculates the list after changing a single meal', async () => {
    const changed: ShoppingList = {
      groups: [{ ...exampleShoppingList.groups[0]!, items: exampleShoppingList.groups[0]!.items.slice(0, 1) }],
      removed_by_fridge: 0,
    };
    const bodies = serveShoppingList((_, call) => (call === 1 ? exampleShoppingList : changed));
    const swapped: Plan = { ...examplePlan, updated_at: '2026-01-06T10:00:00Z' };
    server.use(
      http.get('*/api/plan/meals/monday/lunch/candidates', () =>
        HttpResponse.json<Candidates>({ day: 'monday', slot: 'lunch', recipes: [recipes[0]!] }),
      ),
      http.post('*/api/plan/meals/monday/lunch/swap', () => HttpResponse.json<Plan>(swapped)),
    );
    const user = userEvent.setup();
    renderApp('es', '/shopping');
    await screen.findByRole('region', { name: 'Carnicería' });

    await user.click(screen.getByRole('link', { name: 'Plan' }));
    await user.click(await screen.findByRole('button', { name: 'Cambiar: lunes, Comida' }));
    await user.click(await screen.findByRole('button', { name: 'Propuesta automática' }));
    await screen.findByRole('table');
    await user.click(screen.getByRole('link', { name: 'Compra' }));

    await waitFor(() => expect(items('Frutas y verduras')).toEqual(['ajo 3 ud.']));
    expect(screen.queryByRole('region', { name: 'Carnicería' })).not.toBeInTheDocument();
    expect(bodies.length).toBeGreaterThanOrEqual(2);
  });

  it('CA-06.7: recalculates the list after changing the servings of the plan', async () => {
    const doubled: ShoppingList = {
      groups: [
        {
          ...exampleShoppingList.groups[0]!,
          items: [{ ingredient_id: 'lemon', name: 'limón', quantity: 1, unit: 'unit' }],
        },
      ],
      removed_by_fridge: 0,
    };
    serveShoppingList((_, call) => (call === 1 ? exampleShoppingList : doubled));
    server.use(http.patch('*/api/plan', () => HttpResponse.json<Plan>({ ...examplePlan, servings: 3 })));
    const user = userEvent.setup();
    renderApp('es', '/shopping');
    await screen.findByRole('region', { name: 'Carnicería' });
    await user.click(screen.getByRole('link', { name: 'Plan' }));
    const control = (await screen.findAllByRole('group', { name: 'Raciones del plan' }))[0]!;
    await user.click(within(control).getByRole('button', { name: 'Una ración más' }));
    await within(control).findByText('3');
    await user.click(screen.getByRole('link', { name: 'Compra' }));
    await waitFor(() => expect(items('Frutas y verduras')).toEqual(['limón 1 ud.']));
    expect(screen.queryByRole('region', { name: 'Carnicería' })).not.toBeInTheDocument();
  });

  it('CA-06.8: without connection shows the last saved list with a warning', async () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEYS.lastShoppingList, JSON.stringify(exampleShoppingList));
    unreachable('post', '/api/shopping-list');
    renderApp('es', '/shopping', { storage });
    expect(
      await screen.findByText(
        'Sin conexión con el servidor de casa. Esta es la última lista guardada en este dispositivo y puede no estar al día.',
      ),
    ).toBeInTheDocument();
    expect(item('Frutas y verduras', 'zanahoria')).toBe('zanahoria 523,3 g');
  });

  it('CA-06.8: shows the warning in English and saves each list it sees', async () => {
    serveShoppingList(() => exampleShoppingList);
    const first = renderApp('en', '/shopping');
    await screen.findByRole('region', { name: 'Pantry' });
    expect(JSON.parse(first.storage.entries()[STORAGE_KEYS.lastShoppingList]!)).toEqual(
      exampleShoppingList,
    );
    first.unmount();

    unreachable('post', '/api/shopping-list');
    renderApp('en', '/shopping', { storage: first.storage });
    expect(
      await screen.findByText(
        'No connection to the home server. This is the last list saved on this device and it may be out of date.',
      ),
    ).toBeInTheDocument();
    expect(item('Fruit and vegetables', 'limón')).toBe('limón 1 pc');
  });

  it('CA-06.5: without a household plan, says so and links to the plan', async () => {
    server.use(
      http.post('*/api/shopping-list', () =>
        HttpResponse.json({ detail: { code: 'plan_not_found' } }, { status: 404 }),
      ),
    );
    renderApp('es', '/shopping');
    expect(
      await screen.findByText('Todavía no hay plan de la casa, así que no hay lista de la compra.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir al plan' })).toHaveAttribute('href', '/plan');
  });
});
