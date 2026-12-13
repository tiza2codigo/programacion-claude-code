import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEYS,
  memoryStorage,
  type Candidates,
  type Plan,
  type PlanCreate,
  type RecipeSummary,
  type SwapRequest,
} from '@recetario/client';
import { examplePlan, recipes } from '@recetario/client/mocks/fixtures';
import { renderApp } from '../test/render.tsx';
import { server, unreachable } from '../test/server.ts';

const recipe = (id: string): RecipeSummary => recipes.find((r) => r.id === id)!;
const asMeal = (r: RecipeSummary) => ({
  recipe_id: r.id,
  title: r.title,
  time_minutes: r.time_minutes,
  tags: r.tags,
});

/** El plan de ejemplo con la cena del miércoles cambiada. */
function withWednesdayDinner(r: RecipeSummary): Plan {
  return {
    ...examplePlan,
    updated_at: '2026-01-06T10:00:00Z',
    days: examplePlan.days.map((d) => (d.day === 'wednesday' ? { ...d, dinner: asMeal(r) } : d)),
  };
}

const noPlan = () =>
  server.use(
    http.get('*/api/plan', () =>
      HttpResponse.json({ detail: { code: 'plan_not_found' } }, { status: 404 }),
    ),
  );

const cell = (day: string, slot: number) => {
  const row = screen.getByRole('row', { name: new RegExp(`^${day}`) });
  return within(row).getAllByRole('cell')[slot] as HTMLElement;
};

describe('PlanPage', () => {
  it('CA-03.1: generates a plan of 7 days, Monday to Sunday, with lunch and dinner', async () => {
    noPlan();
    let sent: PlanCreate | undefined;
    server.use(
      http.post('*/api/plan', async ({ request }) => {
        sent = (await request.json()) as PlanCreate;
        return HttpResponse.json<Plan>(examplePlan);
      }),
    );
    const user = userEvent.setup();
    renderApp('es', '/plan');
    expect(await screen.findByText('Todavía no hay plan de la casa.')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Vegetariana' }));
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Tiempo máximo por receta' }),
      '45 min',
    );
    await user.click(screen.getByRole('button', { name: 'Generar plan' }));

    const rows = await screen.findAllByRole('row');
    expect(rows.slice(1).map((r) => within(r).getByRole('rowheader').textContent)).toEqual([
      'lunes',
      'martes',
      'miércoles',
      'jueves',
      'viernes',
      'sábado',
      'domingo',
    ]);
    expect(within(rows[0]!).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Día',
      'Comida',
      'Cena',
    ]);
    expect(sent).toEqual({
      prefs: { tags: ['vegetarian'], max_minutes: 45 },
      servings: 2,
      replace: false,
    });
  });

  it('CA-03.5: shows how many recipes match (6), how many are needed (14) and suggests relaxing', async () => {
    noPlan();
    server.use(
      http.post('*/api/plan', () =>
        HttpResponse.json(
          { detail: { code: 'not_enough_recipes', available: 6, needed: 14 } },
          { status: 422 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp('es', '/plan');
    await user.click(await screen.findByRole('checkbox', { name: 'Vegana' }));
    await user.click(screen.getByRole('checkbox', { name: 'Sin gluten' }));
    await user.click(screen.getByRole('button', { name: 'Generar plan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Solo 6 recetas cumplen estas preferencias y hacen falta 14. Prueba a relajar las preferencias.',
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('CA-03.5: shows the message in English', async () => {
    noPlan();
    server.use(
      http.post('*/api/plan', () =>
        HttpResponse.json(
          { detail: { code: 'not_enough_recipes', available: 6, needed: 14 } },
          { status: 422 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp('en', '/plan');
    await user.click(await screen.findByRole('button', { name: 'Generate plan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only 6 recipes match these preferences and 14 are needed. Try relaxing your preferences.',
    );
  });

  it('CA-03.6: asks for confirmation before replacing the plan', async () => {
    const bodies: PlanCreate[] = [];
    server.use(
      http.post('*/api/plan', async ({ request }) => {
        bodies.push((await request.json()) as PlanCreate);
        return HttpResponse.json<Plan>(withWednesdayDinner(recipe('r001')));
      }),
    );
    const user = userEvent.setup();
    renderApp('es', '/plan');
    await user.click(await screen.findByRole('button', { name: 'Generar plan' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Ya hay un plan de la casa. ¿Quieres sustituirlo por uno nuevo?');
    expect(bodies).toEqual([]);

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(bodies).toEqual([]);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Generar plan' }));
    await user.click(screen.getByRole('button', { name: 'Sustituir el plan' }));
    expect(await screen.findByRole('link', { name: 'Crema de guisante' })).toBeInTheDocument();
    expect(bodies).toHaveLength(1);
    expect(bodies[0]?.replace).toBe(true);
  });

  it('CA-03.6: asks for confirmation in English when another device created a plan meanwhile', async () => {
    noPlan();
    server.use(
      http.post('*/api/plan', () =>
        HttpResponse.json({ detail: { code: 'plan_exists' } }, { status: 409 }),
      ),
    );
    const user = userEvent.setup();
    renderApp('en', '/plan');
    await user.click(await screen.findByRole('button', { name: 'Generate plan' }));
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(
      'There is already a household plan. Do you want to replace it with a new one?',
    );
    expect(screen.getByRole('button', { name: 'Replace the plan' })).toBeInTheDocument();
  });

  it('CA-04.3: changes a meal with an automatic suggestion', async () => {
    let sent: SwapRequest | undefined;
    server.use(
      http.get('*/api/plan/meals/wednesday/dinner/candidates', () =>
        HttpResponse.json<Candidates>({ day: 'wednesday', slot: 'dinner', recipes: [recipe('r001')] }),
      ),
      http.post('*/api/plan/meals/wednesday/dinner/swap', async ({ request }) => {
        sent = (await request.json()) as SwapRequest;
        return HttpResponse.json<Plan>(withWednesdayDinner(recipe('r001')));
      }),
    );
    const user = userEvent.setup();
    renderApp('es', '/plan');
    await user.click(await screen.findByRole('button', { name: 'Cambiar: miércoles, Cena' }));
    await user.click(await screen.findByRole('button', { name: 'Propuesta automática' }));
    expect(await within(cell('miércoles', 1)).findByText('Crema de guisante')).toBeInTheDocument();
    expect(sent).toEqual({ recipe_id: null });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('CA-04.3: changes a meal with a recipe chosen from the list of valid ones', async () => {
    let sent: SwapRequest | undefined;
    const chosen = recipe('r004');
    server.use(
      http.get('*/api/plan/meals/wednesday/dinner/candidates', () =>
        HttpResponse.json<Candidates>({
          day: 'wednesday',
          slot: 'dinner',
          recipes: [recipe('r001'), chosen],
        }),
      ),
      http.post('*/api/plan/meals/wednesday/dinner/swap', async ({ request }) => {
        sent = (await request.json()) as SwapRequest;
        return HttpResponse.json<Plan>(withWednesdayDinner(chosen));
      }),
    );
    const user = userEvent.setup();
    renderApp('en', '/plan');
    await user.click(await screen.findByRole('button', { name: 'Change: Wednesday, Dinner' }));
    const dialog = screen.getByRole('dialog', { name: 'Change: Wednesday, Dinner' });
    const list = await within(dialog).findByRole('list', { name: 'Or choose a recipe' });
    const option = within(list).getByText(chosen.title).closest('li') as HTMLElement;
    await user.click(within(option).getByRole('button', { name: 'Choose' }));
    expect(await within(cell('Wednesday', 1)).findByText(chosen.title)).toBeInTheDocument();
    expect(sent).toEqual({ recipe_id: 'r004' });
  });

  it('CA-04.4: shows «No hay más recetas que cumplan tus preferencias» and keeps the plan', async () => {
    server.use(
      http.get('*/api/plan/meals/monday/lunch/candidates', () =>
        HttpResponse.json<Candidates>({ day: 'monday', slot: 'lunch', recipes: [recipe('r001')] }),
      ),
      http.post('*/api/plan/meals/monday/lunch/swap', () =>
        HttpResponse.json({ detail: { code: 'no_candidates' } }, { status: 409 }),
      ),
    );
    const user = userEvent.setup();
    renderApp('es', '/plan');
    await user.click(await screen.findByRole('button', { name: 'Cambiar: lunes, Comida' }));
    await user.click(screen.getByRole('button', { name: 'Propuesta automática' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hay más recetas que cumplan tus preferencias',
    );
    expect(cell('lunes', 0)).toHaveTextContent('Arroz con espinaca');
  });

  it('CA-04.4: shows the message in English when no valid recipe is left', async () => {
    const user = userEvent.setup();
    renderApp('en', '/plan');
    await user.click(await screen.findByRole('button', { name: 'Change: Monday, Lunch' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'There are no more recipes that match your preferences',
    );
    expect(cell('Monday', 0)).toHaveTextContent('Arroz con espinaca');
  });

  it('CA-05.1: shows the household plan with its preferences and servings', async () => {
    server.use(
      http.get('*/api/plan', () =>
        HttpResponse.json<Plan>({
          ...examplePlan,
          servings: 3,
          prefs: { tags: ['vegetarian', 'quick'], max_minutes: 45 },
        }),
      ),
    );
    renderApp('es', '/plan');
    expect(await screen.findByText('Preferencias: Vegetariana · Rápida · Hasta 45 min')).toBeInTheDocument();
    expect(screen.getAllByRole('group', { name: 'Raciones del plan' })[0]).toHaveTextContent('3');
  });

  it('CA-05.2: loads the example plan: Monday «Arroz con espinaca» and «Crema de champiñón», 2 servings', async () => {
    noPlan();
    const user = userEvent.setup();
    renderApp('es', '/plan');
    await user.click(await screen.findByRole('button', { name: 'Cargar el plan de ejemplo' }));
    expect(await within(await findCell('lunes', 0)).findByText('Arroz con espinaca')).toBeInTheDocument();
    expect(cell('lunes', 1)).toHaveTextContent('Crema de champiñón');
    expect(screen.getAllByRole('group', { name: 'Raciones del plan' })[0]).toHaveTextContent('2');
  });

  it('CA-05.3: without connection shows the last saved plan, with a notice and read-only', async () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEYS.lastPlan, JSON.stringify(examplePlan));
    unreachable('get', '/api/plan');
    renderApp('es', '/plan', { storage });
    expect(await screen.findByText(
      'Sin conexión con el servidor de casa. Este es el último plan guardado en este dispositivo y no se puede cambiar.',
    )).toBeInTheDocument();
    expect(cell('lunes', 0)).toHaveTextContent('Arroz con espinaca');
    expect(screen.queryByRole('button', { name: /^Cambiar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generar plan' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Una ración más' })).toBeDisabled();
  });

  it('CA-05.3: shows the offline notice in English', async () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEYS.lastPlan, JSON.stringify(examplePlan));
    unreachable('get', '/api/plan');
    renderApp('en', '/plan', { storage });
    expect(await screen.findByText(
      "No connection to the home server. This is the last plan saved on this device and it can't be changed.",
    )).toBeInTheDocument();
  });

  it('CA-05.3: saves the plan it sees on the device', async () => {
    const { storage } = renderApp('es', '/plan');
    await screen.findByRole('table');
    expect(JSON.parse(storage.entries()[STORAGE_KEYS.lastPlan]!)).toEqual(examplePlan);
  });

  it('CA-05.4: shows the plan changed by another device when I come back to the app', async () => {
    renderApp('es', '/plan');
    expect(await within(await findCell('miércoles', 1)).findByText(examplePlan.days[2]!.dinner.title)).toBeInTheDocument();

    server.use(http.get('*/api/plan', () => HttpResponse.json<Plan>(withWednesdayDinner(recipe('r001')))));
    act(() => {
      window.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await within(cell('miércoles', 1)).findByText('Crema de guisante')).toBeInTheDocument();
  });

  it('CA-05.4: reloads the plan when I open the screen again', async () => {
    const user = userEvent.setup();
    renderApp('es', '/plan');
    await screen.findByRole('table');
    await user.click(screen.getByRole('link', { name: 'Catálogo' }));
    server.use(http.get('*/api/plan', () => HttpResponse.json<Plan>(withWednesdayDinner(recipe('r001')))));
    await user.click(screen.getByRole('link', { name: 'Plan' }));
    expect(await within(await findCell('miércoles', 1)).findByText('Crema de guisante')).toBeInTheDocument();
  });

  it('CA-06.7: changes the servings of the plan', async () => {
    let sent: unknown;
    server.use(
      http.patch('*/api/plan', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json<Plan>({ ...examplePlan, servings: 3 });
      }),
    );
    const user = userEvent.setup();
    renderApp('en', '/plan');
    const control = (await screen.findAllByRole('group', { name: 'Plan servings' }))[0]!;
    await user.click(within(control).getByRole('button', { name: 'One serving more' }));
    expect(await within(control).findByText('3')).toBeInTheDocument();
    expect(sent).toEqual({ servings: 3 });
  });
});

async function findCell(day: string, slot: number) {
  await screen.findByRole('row', { name: new RegExp(`^${day}`) });
  return cell(day, slot);
}
