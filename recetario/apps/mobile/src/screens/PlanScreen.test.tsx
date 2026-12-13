import { fireEvent, screen, within } from 'expo-router/testing-library';
import { http, HttpResponse } from 'msw';
import { AppState, type AppStateStatus } from 'react-native';
import {
  DAYS,
  STORAGE_KEYS,
  type Candidates,
  type Plan,
  type PlanCreate,
  type RecipeSummary,
  type SwapRequest,
} from '@recetario/client';
import { examplePlan, recipes } from '@recetario/client/mocks/fixtures';
import { deviceEntries, renderApp } from '../test/render.tsx';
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

/** Comida o cena de un día del plan. */
const meal = (day: string, slot: string) =>
  within(within(screen.getByLabelText(day)).getByLabelText(slot));
const findMeal = async (day: string, slot: string) => {
  await screen.findByLabelText(day);
  return meal(day, slot);
};

const notEnough = () =>
  server.use(
    http.post('*/api/plan', () =>
      HttpResponse.json(
        { detail: { code: 'not_enough_recipes', available: 6, needed: 14 } },
        { status: 422 },
      ),
    ),
  );

describe('PlanScreen', () => {
  it('CA-03.1: generates a plan of 7 days, Monday to Sunday, with lunch and dinner', async () => {
    noPlan();
    let sent: PlanCreate | undefined;
    server.use(
      http.post('*/api/plan', async ({ request }) => {
        sent = (await request.json()) as PlanCreate;
        return HttpResponse.json<Plan>(examplePlan);
      }),
    );
    await renderApp('/plan');
    expect(await screen.findByText('Todavía no hay plan de la casa.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Vegetariana' }));
    const time = screen.getByLabelText('Tiempo máximo por receta');
    await fireEvent.press(within(time).getByRole('radio', { name: '45 min' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Generar plan' }));

    const days = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
    await screen.findByLabelText('lunes');
    expect(
      screen.getAllByRole('header').map((h) => h.props.children).filter((t) => days.includes(t)),
    ).toEqual(days);
    for (const day of days) {
      expect(within(screen.getByLabelText(day)).getByLabelText('Comida')).toBeOnTheScreen();
      expect(within(screen.getByLabelText(day)).getByLabelText('Cena')).toBeOnTheScreen();
    }
    expect(sent).toEqual({
      prefs: { tags: ['vegetarian'], max_minutes: 45 },
      servings: 2,
      replace: false,
    });
  });

  it('CA-03.5: shows how many recipes match (6), how many are needed (14) and suggests relaxing', async () => {
    noPlan();
    notEnough();
    await renderApp('/plan');
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Vegana' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Sin gluten' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Generar plan' }));
    expect(
      await screen.findByText(
        'Solo 6 recetas cumplen estas preferencias y hacen falta 14. Prueba a relajar las preferencias.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByLabelText('lunes')).not.toBeOnTheScreen();
  });

  it('CA-03.5: shows the message in English', async () => {
    noPlan();
    notEnough();
    await renderApp('/plan', { language: 'en' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Generate plan' }));
    expect(
      await screen.findByText(
        'Only 6 recipes match these preferences and 14 are needed. Try relaxing your preferences.',
      ),
    ).toBeOnTheScreen();
  });

  it('CA-03.6: asks for confirmation before replacing the plan', async () => {
    const bodies: PlanCreate[] = [];
    server.use(
      http.post('*/api/plan', async ({ request }) => {
        bodies.push((await request.json()) as PlanCreate);
        return HttpResponse.json<Plan>(withWednesdayDinner(recipe('r001')));
      }),
    );
    await renderApp('/plan');
    await fireEvent.press(await screen.findByRole('button', { name: 'Generar plan' }));
    expect(
      screen.getByText('Ya hay un plan de la casa. ¿Quieres sustituirlo por uno nuevo?'),
    ).toBeOnTheScreen();
    expect(bodies).toEqual([]);

    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(bodies).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Sustituir el plan' })).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Generar plan' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sustituir el plan' }));
    expect(await meal('miércoles', 'Cena').findByText('Crema de guisante')).toBeOnTheScreen();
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
    await renderApp('/plan', { language: 'en' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Generate plan' }));
    expect(
      await screen.findByText(
        'There is already a household plan. Do you want to replace it with a new one?',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Replace the plan' })).toBeOnTheScreen();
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
    await renderApp('/plan');
    await fireEvent.press(await screen.findByRole('button', { name: 'Cambiar: miércoles, Cena' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Propuesta automática' }));
    expect(await meal('miércoles', 'Cena').findByText('Crema de guisante')).toBeOnTheScreen();
    expect(sent).toEqual({ recipe_id: null });
    expect(screen.queryByRole('button', { name: 'Propuesta automática' })).not.toBeOnTheScreen();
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
    await renderApp('/plan', { language: 'en' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Change: Wednesday, Dinner' }));
    expect(screen.getByRole('header', { name: 'Change: Wednesday, Dinner' })).toBeOnTheScreen();
    const list = within(await screen.findByLabelText('Or choose a recipe'));
    await fireEvent.press(list.getByRole('button', { name: `Choose: ${chosen.title}` }));
    expect(await meal('Wednesday', 'Dinner').findByText(chosen.title)).toBeOnTheScreen();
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
    await renderApp('/plan');
    await fireEvent.press(await screen.findByRole('button', { name: 'Cambiar: lunes, Comida' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Propuesta automática' }));
    expect(
      await screen.findByText('No hay más recetas que cumplan tus preferencias'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(meal('lunes', 'Comida').getByText('Arroz con espinaca')).toBeOnTheScreen();
  });

  it('CA-04.4: shows the message in English when no valid recipe is left', async () => {
    await renderApp('/plan', { language: 'en' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Change: Monday, Lunch' }));
    expect(
      await screen.findByText('There are no more recipes that match your preferences'),
    ).toBeOnTheScreen();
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
    await renderApp('/plan');
    expect(
      await screen.findByText('Preferencias: Vegetariana · Rápida · Hasta 45 min'),
    ).toBeOnTheScreen();
    expect(within(screen.getAllByLabelText('Raciones del plan')[0]!).getByText('3')).toBeOnTheScreen();
  });

  it('CA-05.2: loads the example plan: Monday «Arroz con espinaca» and «Crema de champiñón», 2 servings', async () => {
    noPlan();
    await renderApp('/plan');
    await fireEvent.press(await screen.findByRole('button', { name: 'Cargar el plan de ejemplo' }));
    expect((await findMeal('lunes', 'Comida')).getByText('Arroz con espinaca')).toBeOnTheScreen();
    expect(meal('lunes', 'Cena').getByText('Crema de champiñón')).toBeOnTheScreen();
    expect(within(screen.getAllByLabelText('Raciones del plan')[0]!).getByText('2')).toBeOnTheScreen();
  });

  it('CA-05.3: without connection shows the last saved plan, with a notice and read-only', async () => {
    unreachable('get', '/api/plan');
    await renderApp('/plan', { lastPlan: examplePlan });
    expect(
      await screen.findByText(
        'Sin conexión con el servidor de casa. Este es el último plan guardado en este dispositivo y no se puede cambiar.',
      ),
    ).toBeOnTheScreen();
    expect(meal('lunes', 'Comida').getByText('Arroz con espinaca')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Cambiar/ })).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Generar plan' })).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Una ración más' })).toBeDisabled();
  });

  it('CA-05.3: shows the offline notice in English', async () => {
    unreachable('get', '/api/plan');
    await renderApp('/plan', { language: 'en', lastPlan: examplePlan });
    expect(
      await screen.findByText(
        "No connection to the home server. This is the last plan saved on this device and it can't be changed.",
      ),
    ).toBeOnTheScreen();
  });

  it('CA-05.3: saves the plan it sees on the device', async () => {
    await renderApp('/plan');
    await screen.findByLabelText('lunes');
    expect(JSON.parse((await deviceEntries())[STORAGE_KEYS.lastPlan]!)).toEqual(examplePlan);
  });

  it('CA-05.4: shows the plan changed by another device when I come back to the app', async () => {
    // En los tests, `AppState.addEventListener` es un mock de jest-expo: se avisa a quien escucha.
    const addEventListener = jest.mocked(AppState.addEventListener);
    const appStateChanges = (state: AppStateStatus) => {
      for (const [type, listener] of addEventListener.mock.calls) {
        if (type === 'change') (listener as (state: AppStateStatus) => void)(state);
      }
    };
    await renderApp('/plan');
    expect(
      (await findMeal('miércoles', 'Cena')).getByText(examplePlan.days[2]!.dinner.title),
    ).toBeOnTheScreen();

    server.use(
      http.get('*/api/plan', () => HttpResponse.json<Plan>(withWednesdayDinner(recipe('r001')))),
    );
    appStateChanges('background');
    appStateChanges('active');
    expect(await meal('miércoles', 'Cena').findByText('Crema de guisante')).toBeOnTheScreen();
  });

  it('CA-05.4: reloads the plan when I open the tab again', async () => {
    await renderApp('/plan');
    await screen.findByLabelText('lunes');
    await fireEvent.press(screen.getByLabelText('Catálogo'));
    await screen.findByRole('header', { name: 'Catálogo' });
    server.use(
      http.get('*/api/plan', () => HttpResponse.json<Plan>(withWednesdayDinner(recipe('r001')))),
    );
    await fireEvent.press(screen.getByLabelText('Plan'));
    expect(await meal('miércoles', 'Cena').findByText('Crema de guisante')).toBeOnTheScreen();
  });

  it('CA-06.7: changes the servings of the plan', async () => {
    let sent: unknown;
    server.use(
      http.patch('*/api/plan', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json<Plan>({ ...examplePlan, servings: 3 });
      }),
    );
    await renderApp('/plan', { language: 'en' });
    await screen.findByLabelText('Monday');
    const control = within(screen.getAllByLabelText('Plan servings')[0]!);
    await fireEvent.press(control.getByRole('button', { name: 'One serving more' }));
    expect(await control.findByText('3')).toBeOnTheScreen();
    expect(sent).toEqual({ servings: 3 });
  });

  it('CA-13.2: the days of the plan are in English while the titles stay as in data/', async () => {
    await renderApp('/plan', { language: 'en' });
    for (const day of DAYS) {
      const label = day[0]!.toUpperCase() + day.slice(1);
      expect(await screen.findByLabelText(label)).toBeOnTheScreen();
    }
    expect(meal('Monday', 'Lunch').getByText('Arroz con espinaca')).toBeOnTheScreen();
  });
});
