import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { http, HttpResponse } from 'msw';
import { Share } from 'react-native';
import {
  shoppingListText,
  STORAGE_KEYS,
  type Candidates,
  type IngredientList,
  type Plan,
  type ShoppingList,
  type ShoppingListRequest,
} from '@recetario/client';
import { examplePlan, ingredients, recipes } from '@recetario/client/mocks/fixtures';
import { exampleShoppingList, shoppingListWithFridge } from '../test/data.ts';
import { deviceEntries, renderApp } from '../test/render.tsx';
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

/** Filas «nombre, cantidad» de un grupo, en el orden de la pantalla. */
const rows = (group: string) =>
  within(screen.getByLabelText(group))
    .getAllByLabelText(/, /)
    .map((row) => row.props.accessibilityLabel as string);

const groupNames = () =>
  screen
    .getAllByRole('header')
    .map((h) => h.props.children as string)
    .filter((name) => name !== 'Compra' && name !== 'Shopping');

describe('ShoppingScreen', () => {
  it('CA-06.5: shows the groups in aisle order and the items in the order of the API', async () => {
    serveShoppingList(() => exampleShoppingList);
    await renderApp('/shopping');
    await screen.findByLabelText('Frutas y verduras');
    expect(groupNames()).toEqual([
      'Frutas y verduras',
      'Carnicería',
      'Pescadería',
      'Lácteos y huevos',
      'Despensa',
    ]);
    expect(rows('Carnicería')).toEqual(['jamón cocido, 73,3 g', 'pollo, 250 g', 'ternera, 250 g']);
  });

  it('CA-06.3: shows the quantities with one decimal and the units in Spanish', async () => {
    serveShoppingList(() => exampleShoppingList);
    await renderApp('/shopping');
    await screen.findByLabelText('Frutas y verduras');
    expect(rows('Frutas y verduras')).toContain('zanahoria, 523,3 g');
    expect(rows('Frutas y verduras')).toContain('limón, 1 ud.');
    expect(rows('Despensa')).toContain('vinagre, 1 cda.');
  });

  it('CA-13.3: in English shows 523.3 g, 1 pc and «Fruit and vegetables»', async () => {
    serveShoppingList(() => exampleShoppingList);
    await renderApp('/shopping', { language: 'en' });
    await screen.findByLabelText('Fruit and vegetables');
    expect(rows('Fruit and vegetables')).toContain('zanahoria, 523.3 g');
    expect(rows('Fruit and vegetables')).toContain('limón, 1 pc');
  });

  it('CA-07.2: without a confirmed fridge sends it empty and shows no removed counter', async () => {
    const bodies = serveShoppingList(() => exampleShoppingList);
    await renderApp('/shopping');
    await screen.findByLabelText('Frutas y verduras');
    expect(bodies).toEqual([{ fridge: [] }]);
    expect(screen.queryByText(/quitados? por estar en la nevera/)).not.toBeOnTheScreen();
  });

  it('CA-07.1, CA-07.3: sends the session fridge and says how many ingredients were removed', async () => {
    const bodies = serveShoppingList((body) =>
      (body.fridge?.length ?? 0) > 0 ? shoppingListWithFridge : exampleShoppingList,
    );
    server.use(
      http.get('*/api/ingredients', ({ request }) => {
        const q = new URL(request.url).searchParams.get('q');
        const id = q === 'huev' ? 'egg' : 'tomato';
        return HttpResponse.json<IngredientList>({
          ingredients: ingredients.filter((i) => i.id === id),
        });
      }),
    );
    await renderApp('/fridge');
    await fireEvent.press(await screen.findByRole('button', { name: 'Escribir ingredientes a mano' }));
    for (const [text, name] of [
      ['huev', 'huevo'],
      ['tomat', 'tomate'],
    ] as const) {
      await fireEvent.changeText(screen.getByLabelText('Añadir ingrediente'), text);
      await fireEvent.press(await screen.findByRole('button', { name }));
    }
    await fireEvent.press(screen.getByRole('button', { name: 'Buscar recetas' }));
    await fireEvent.press(screen.getByLabelText('Compra'));

    expect(await screen.findByText('2 ingredientes quitados por estar en la nevera')).toBeOnTheScreen();
    expect(bodies.at(-1)).toEqual({ fridge: ['egg', 'tomato'] });
    // El huevo era lo único de «Lácteos y huevos»: el grupo ya no aparece.
    expect(screen.queryByLabelText('Lácteos y huevos')).not.toBeOnTheScreen();
    expect(rows('Frutas y verduras')).not.toContain('tomate, 400 g');
  });

  it('CA-07.3: shows the counter in English, in singular', async () => {
    serveShoppingList(() => ({ ...exampleShoppingList, removed_by_fridge: 1 }));
    await renderApp('/shopping', { language: 'en' });
    expect(await screen.findByText('1 ingredient removed because it is in the fridge')).toBeOnTheScreen();
  });

  it('CA-06.6: recalculates the list after changing a single meal', async () => {
    const r001 = recipes.find((r) => r.id === 'r001')!;
    const swapped: Plan = {
      ...examplePlan,
      days: examplePlan.days.map((d) =>
        d.day === 'monday'
          ? {
              ...d,
              lunch: {
                recipe_id: r001.id,
                title: r001.title,
                time_minutes: r001.time_minutes,
                tags: r001.tags,
              },
            }
          : d,
      ),
    };
    const bodies = serveShoppingList((_, call) =>
      call === 1
        ? exampleShoppingList
        : {
            groups: [
              {
                category: 'produce',
                name: 'Frutas y verduras',
                aisle_order: 1,
                items: [{ ingredient_id: 'pea', name: 'guisante', quantity: 300, unit: 'g' }],
              },
            ],
            removed_by_fridge: 0,
          },
    );
    server.use(
      http.get('*/api/plan/meals/monday/lunch/candidates', () =>
        HttpResponse.json<Candidates>({ day: 'monday', slot: 'lunch', recipes: [r001] }),
      ),
      http.post('*/api/plan/meals/monday/lunch/swap', () => HttpResponse.json<Plan>(swapped)),
    );
    await renderApp('/shopping');
    await screen.findByLabelText('Frutas y verduras');
    await fireEvent.press(screen.getByLabelText('Plan'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Cambiar: lunes, Comida' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Propuesta automática' }));
    await screen.findByText(r001.title);
    await fireEvent.press(screen.getByLabelText('Compra'));
    await waitFor(() => expect(rows('Frutas y verduras')).toEqual(['guisante, 300 g']));
    expect(bodies.length).toBeGreaterThanOrEqual(2);
  });

  it('CA-06.7: recalculates the list after changing the servings of the plan', async () => {
    serveShoppingList((_, call) => ({
      ...exampleShoppingList,
      groups: [
        {
          category: 'meat',
          name: 'Carnicería',
          aisle_order: 2,
          items: [
            { ingredient_id: 'chicken', name: 'pollo', quantity: call === 1 ? 250 : 500, unit: 'g' },
          ],
        },
      ],
    }));
    server.use(http.patch('*/api/plan', () => HttpResponse.json<Plan>({ ...examplePlan, servings: 4 })));
    await renderApp('/shopping');
    await screen.findByLabelText('Carnicería');
    expect(rows('Carnicería')).toEqual(['pollo, 250 g']);
    await fireEvent.press(screen.getByLabelText('Plan'));
    await screen.findByLabelText('lunes');
    const control = within(screen.getAllByLabelText('Raciones del plan')[0]!);
    await fireEvent.press(control.getByRole('button', { name: 'Una ración más' }));
    await control.findByText('4');
    await fireEvent.press(screen.getByLabelText('Compra'));
    await waitFor(() => expect(rows('Carnicería')).toEqual(['pollo, 500 g']));
  });

  it('CA-06.8: without connection shows the last saved list with a warning', async () => {
    unreachable('post', '/api/shopping-list');
    await renderApp('/shopping', { lastShoppingList: exampleShoppingList });
    expect(
      await screen.findByText(
        'Sin conexión con el servidor de casa. Esta es la última lista guardada en este dispositivo y puede no estar al día.',
      ),
    ).toBeOnTheScreen();
    expect(rows('Frutas y verduras')).toContain('zanahoria, 523,3 g');
  });

  it('CA-06.8: shows the warning in English and saves each list it sees', async () => {
    serveShoppingList(() => exampleShoppingList);
    await renderApp('/shopping', { language: 'en' });
    await screen.findByLabelText('Fruit and vegetables');
    expect(JSON.parse((await deviceEntries())[STORAGE_KEYS.lastShoppingList]!)).toEqual(
      exampleShoppingList,
    );

    // Se cierra la app y se vuelve a abrir, ya sin conexión: sale la lista que guardó.
    unreachable('post', '/api/shopping-list');
    await renderApp('/shopping', 'as-left');
    expect(
      await screen.findByText(
        'No connection to the home server. This is the last list saved on this device and it may be out of date.',
      ),
    ).toBeOnTheScreen();
  });

  describe('share (HU-14)', () => {
    let share: jest.SpyInstance;
    beforeEach(() => {
      share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    });
    afterEach(() => share.mockRestore());

    it('CA-14.1, CA-14.2: opens the system share menu with the list grouped by aisle', async () => {
      serveShoppingList(() => exampleShoppingList);
      await renderApp('/shopping');
      await screen.findByLabelText('Frutas y verduras');
      await fireEvent.press(screen.getByRole('button', { name: 'Compartir' }));

      expect(share).toHaveBeenCalledTimes(1);
      const [{ title, message }] = share.mock.calls[0] as [{ title: string; message: string }];
      expect(title).toBe('Lista de la compra');
      expect(message).toBe(shoppingListText(exampleShoppingList, 'es'));
      expect(message).toContain('Frutas y verduras\n- ajo: 3 ud.\n');
      expect(message).toContain('\n\nCarnicería\n- jamón cocido: 73,3 g\n- pollo: 250 g\n');
      expect(message.indexOf('Carnicería')).toBeLessThan(message.indexOf('Despensa'));
    });

    it('CA-14.3: in English shares the text in English', async () => {
      serveShoppingList(() => exampleShoppingList);
      await renderApp('/shopping', { language: 'en' });
      await screen.findByLabelText('Fruit and vegetables');
      await fireEvent.press(screen.getByRole('button', { name: 'Share' }));

      const [{ title, message }] = share.mock.calls[0] as [{ title: string; message: string }];
      expect(title).toBe('Shopping list');
      expect(message).toContain('Fruit and vegetables\n');
      expect(message).toContain('- zanahoria: 523.3 g');
      expect(message).toContain('- limón: 1 pc');
    });

    it('CA-14.4: without connection shares the last saved list', async () => {
      unreachable('post', '/api/shopping-list');
      await renderApp('/shopping', { lastShoppingList: exampleShoppingList });
      await screen.findByLabelText('Frutas y verduras');
      await fireEvent.press(screen.getByRole('button', { name: 'Compartir' }));
      expect(share).toHaveBeenCalledWith(
        expect.objectContaining({ message: shoppingListText(exampleShoppingList, 'es') }),
      );
    });

    it('CA-14.5: with nothing to buy there is no share button', async () => {
      serveShoppingList(() => ({ groups: [], removed_by_fridge: 0 }));
      await renderApp('/shopping');
      await screen.findByText('No hace falta comprar nada para este plan.');
      expect(screen.queryByRole('button', { name: 'Compartir' })).not.toBeOnTheScreen();
    });

    it('CA-14.5: without a household plan there is no share button', async () => {
      server.use(
        http.post('*/api/shopping-list', () =>
          HttpResponse.json({ detail: { code: 'plan_not_found' } }, { status: 404 }),
        ),
      );
      await renderApp('/shopping');
      await screen.findByText('Todavía no hay plan de la casa, así que no hay lista de la compra.');
      expect(screen.queryByRole('button', { name: 'Compartir' })).not.toBeOnTheScreen();
    });
  });

  it('CA-06.5: without a household plan, says so and links to the plan', async () => {
    server.use(
      http.post('*/api/shopping-list', () =>
        HttpResponse.json({ detail: { code: 'plan_not_found' } }, { status: 404 }),
      ),
    );
    const app = await renderApp('/shopping');
    expect(
      await screen.findByText('Todavía no hay plan de la casa, así que no hay lista de la compra.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('link', { name: 'Ir al plan' }));
    await screen.findByRole('header', { name: 'Plan' });
    expect(app.getPathname()).toBe('/plan');
  });
});
