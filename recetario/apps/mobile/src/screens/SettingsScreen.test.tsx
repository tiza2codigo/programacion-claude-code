import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { getLocales } from 'expo-localization';
import { http, HttpResponse } from 'msw';
import {
  SETTINGS_KEYS,
  type Allergies,
  type IngredientList,
  type RecipeList,
  type VisionHealth,
} from '@recetario/client';
import { examplePlan, ingredients, recipes } from '@recetario/client/mocks/fixtures';
import { exampleShoppingList } from '../test/data.ts';
import { BASE_URL, deviceEntries, renderApp } from '../test/render.tsx';
import { recordRequests, server } from '../test/server.ts';

jest.mock('expo-localization', () => ({
  getLocales: jest.fn(() => [{ languageTag: 'es-ES', languageCode: 'es' }]),
}));

/** Un puerto cerrado de `localhost`: ahí no hay servidor (D21). */
const CLOSED_PORT = 'http://localhost:9';

const visionHealth = (status: VisionHealth['status']) =>
  server.use(
    http.get('*/vision/health', () =>
      HttpResponse.json<VisionHealth>({ status, model: 'qwen3-vl:2b-instruct' }),
    ),
  );

async function testConnection(address: string, buttonLabel = 'Probar conexión') {
  const field = await screen.findByLabelText(/^(Dirección del servidor de casa|Home server address)$/);
  await fireEvent.changeText(field, address);
  await fireEvent.press(screen.getByRole('button', { name: buttonLabel }));
}

describe('First start without a home server (HU-08)', () => {
  it('CA-08.1: asks for the home server address before anything else', async () => {
    const urls = recordRequests();
    const app = await renderApp('/', { serverUrl: null });
    expect(await screen.findByRole('header', { name: 'Conecta con el servidor de casa' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/setup');
    expect(screen.queryByLabelText('Catálogo')).not.toBeOnTheScreen();
    // Tampoco se puede llegar a las pestañas por otro camino.
    await renderApp('/catalog', { serverUrl: null });
    expect(await screen.findByRole('header', { name: 'Conecta con el servidor de casa' })).toBeOnTheScreen();
    expect(urls).toEqual([]);
  });

  it('CA-08.1: asks for it in English', async () => {
    await renderApp('/', { serverUrl: null, language: 'en' });
    expect(await screen.findByRole('header', { name: 'Connect to the home server' })).toBeOnTheScreen();
    expect(screen.getByText('To use the app, type the address of the home server.')).toBeOnTheScreen();
  });

  it('CA-08.1: without an address, the last saved plan and shopping list can still be seen', async () => {
    const urls = recordRequests();
    await renderApp('/', {
      serverUrl: null,
      lastPlan: examplePlan,
      lastShoppingList: exampleShoppingList,
    });
    await fireEvent.press(await screen.findByRole('link', { name: 'Ver el último plan guardado' }));
    expect(
      await screen.findByText(
        'Sin conexión con el servidor de casa. Este es el último plan guardado en este dispositivo y no se puede cambiar.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('Arroz con espinaca')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Generar plan' })).not.toBeOnTheScreen();

    await renderApp('/', { serverUrl: null, lastShoppingList: exampleShoppingList });
    await fireEvent.press(await screen.findByRole('link', { name: 'Ver la última lista guardada' }));
    expect(await screen.findByText(/Esta es la última lista guardada/)).toBeOnTheScreen();
    expect(screen.getByLabelText('zanahoria, 523,3 g')).toBeOnTheScreen();
    // Sin dirección no sale ninguna petición.
    expect(urls).toEqual([]);
  });

  it('CA-08.1: without saved copies, there is nothing else to see', async () => {
    await renderApp('/', { serverUrl: null });
    await screen.findByRole('header', { name: 'Conecta con el servidor de casa' });
    expect(screen.queryByRole('link', { name: 'Ver el último plan guardado' })).not.toBeOnTheScreen();
  });

  it('CA-08.3: the saved address is used at once and is still there when the app is opened again', async () => {
    const app = await renderApp('/', { serverUrl: null });
    await testConnection('localhost:8080', 'Guardar y empezar');
    expect(await screen.findByRole('header', { name: 'Catálogo' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/catalog');
    expect((await deviceEntries())[SETTINGS_KEYS.serverUrl]).toBe(BASE_URL);

    // Se cierra la app y se vuelve a abrir con lo que quedó guardado.
    const reopened = await renderApp('/', 'as-left');
    expect(await screen.findByRole('header', { name: 'Catálogo' })).toBeOnTheScreen();
    expect(reopened.getPathname()).toBe('/catalog');
  });

  it('D16: an http address outside the home network is not accepted', async () => {
    await renderApp('/', { serverUrl: null });
    await testConnection('http://example.com', 'Guardar y empezar');
    expect(
      await screen.findByText('Con http solo se puede usar una dirección de la red de casa.'),
    ).toBeOnTheScreen();
    expect((await deviceEntries())[SETTINGS_KEYS.serverUrl]).toBeUndefined();
  });

  it('CA-08.1: an address that is not valid is not saved', async () => {
    await renderApp('/', { serverUrl: null, language: 'en' });
    await testConnection('localhost:8080/api', 'Save and start');
    expect(await screen.findByText(/^That address is not valid/)).toBeOnTheScreen();
    expect((await deviceEntries())[SETTINGS_KEYS.serverUrl]).toBeUndefined();
  });
});

describe('Settings · test connection (CA-08.2)', () => {
  it('CA-08.2: says «Conectado» when the server answers and vision has the model', async () => {
    const urls = recordRequests();
    await renderApp('/settings');
    await testConnection(BASE_URL);
    expect(await screen.findByText('Conectado')).toBeOnTheScreen();
    expect(urls.filter((url) => url.endsWith('/health'))).toEqual([
      `${BASE_URL}/api/health`,
      `${BASE_URL}/vision/health`,
    ]);
    expect(urls.every((url) => url.startsWith(`${BASE_URL}/`))).toBe(true);
  });

  it('CA-08.2: says «No se encuentra el servidor» for a closed port of localhost', async () => {
    server.use(http.get(`${CLOSED_PORT}/*`, () => HttpResponse.error()));
    await renderApp('/settings');
    await testConnection(CLOSED_PORT);
    expect(await screen.findByText('No se encuentra el servidor')).toBeOnTheScreen();
  });

  it('CA-08.2: says «El servicio de visión no está disponible» and that all but the photo works', async () => {
    visionHealth('ollama-down');
    await renderApp('/settings');
    await testConnection(BASE_URL);
    expect(
      await screen.findByText(
        'El servicio de visión no está disponible. Todo funciona salvo la foto de la nevera.',
      ),
    ).toBeOnTheScreen();
  });

  it('CA-08.2: a stopped vision service is also «no está disponible»', async () => {
    server.use(http.get('*/vision/health', () => new HttpResponse(null, { status: 502 })));
    await renderApp('/settings');
    await testConnection(BASE_URL);
    expect(await screen.findByText(/^El servicio de visión no está disponible/)).toBeOnTheScreen();
  });

  it('CA-08.2: says «El servidor no tiene el modelo de visión»', async () => {
    visionHealth('no-model');
    await renderApp('/settings');
    await testConnection(BASE_URL);
    expect(
      await screen.findByText(
        'El servidor no tiene el modelo de visión. Todo funciona salvo la foto de la nevera.',
      ),
    ).toBeOnTheScreen();
  });

  it('CA-08.2: shows the four messages in English', async () => {
    await renderApp('/settings', { language: 'en' });
    await testConnection(BASE_URL, 'Test connection');
    expect(await screen.findByText('Connected')).toBeOnTheScreen();

    server.use(http.get(`${CLOSED_PORT}/*`, () => HttpResponse.error()));
    await testConnection(CLOSED_PORT, 'Test connection');
    expect(await screen.findByText('Server not found')).toBeOnTheScreen();

    visionHealth('ollama-down');
    await testConnection(BASE_URL, 'Test connection');
    expect(await screen.findByText(/^The vision service is not available/)).toBeOnTheScreen();

    visionHealth('no-model');
    await testConnection(BASE_URL, 'Test connection');
    expect(
      await screen.findByText(
        'The server does not have the vision model. Everything works except the fridge photo.',
      ),
    ).toBeOnTheScreen();
  });

  it('CA-08.3: changing the address in Settings keeps the new one on the device', async () => {
    await renderApp('/settings');
    expect(await screen.findByLabelText('Dirección del servidor de casa')).toHaveDisplayValue(BASE_URL);
    await testConnection('http://127.0.0.1:8080', 'Guardar la dirección');
    expect(await screen.findByText('Dirección guardada')).toBeOnTheScreen();
    expect((await deviceEntries())[SETTINGS_KEYS.serverUrl]).toBe('http://127.0.0.1:8080');
  });
});

describe('Settings · language (HU-13)', () => {
  it('CA-13.1: without a chosen language, follows the device: English if it is in English', async () => {
    jest.mocked(getLocales).mockReturnValueOnce([{ languageTag: 'en-GB' } as never]);
    await renderApp('/', { language: null });
    expect(await screen.findByLabelText('Catalog')).toBeOnTheScreen();
  });

  it('CA-13.1: without a chosen language, Spanish in any other case', async () => {
    jest.mocked(getLocales).mockReturnValueOnce([{ languageTag: 'fr-FR' } as never]);
    await renderApp('/', { language: null });
    expect(await screen.findByLabelText('Catálogo')).toBeOnTheScreen();
  });

  it('CA-13.2: choosing «English» turns every text into English and keeps the titles of data/', async () => {
    const vegan = recipes.filter((r) => r.tags.includes('vegan'));
    server.use(http.get('*/api/recipes', () => HttpResponse.json<RecipeList>({ recipes: vegan })));
    await renderApp('/settings');
    const picker = within(await screen.findByLabelText('Idioma'));
    await fireEvent.press(picker.getByRole('radio', { name: 'English' }));
    expect(await screen.findByRole('header', { name: 'Settings' })).toBeOnTheScreen();
    expect(within(screen.getByLabelText('Language')).getByRole('radio', { name: 'English' })).toBeChecked();

    await fireEvent.press(screen.getByLabelText('Catalog'));
    expect(await screen.findByText(`${vegan.length} recipes`)).toBeOnTheScreen();
    expect(screen.getAllByText('Vegan').length).toBeGreaterThan(0);
    expect(screen.queryByText('Vegana')).not.toBeOnTheScreen();
    expect(screen.getByText(vegan[0]!.title)).toBeOnTheScreen();
  });

  it('CA-13.4: the chosen language stays when the app is opened again, only on this device', async () => {
    await renderApp('/settings');
    await fireEvent.press(
      within(await screen.findByLabelText('Idioma')).getByRole('radio', { name: 'English' }),
    );
    await screen.findByRole('header', { name: 'Settings' });
    expect((await deviceEntries())[SETTINGS_KEYS.language]).toBe('en');

    // Se cierra y se vuelve a abrir con lo que guardó: sigue en inglés.
    await renderApp('/settings', 'as-left');
    expect(await screen.findByRole('header', { name: 'Settings' })).toBeOnTheScreen();
  });
});

describe('Settings · household allergies (CA-12.5)', () => {
  /** Las alergias de la casa viven en el servidor: aquí, en una variable compartida. */
  function serveAllergies(initial: string[]) {
    const household = { ids: initial };
    const puts: string[][] = [];
    server.use(
      http.get('*/api/allergies', () => HttpResponse.json<Allergies>({ ingredient_ids: household.ids })),
      http.put('*/api/allergies', async ({ request }) => {
        const body = (await request.json()) as Allergies;
        puts.push(body.ingredient_ids);
        household.ids = [...body.ingredient_ids];
        return HttpResponse.json<Allergies>({ ingredient_ids: household.ids });
      }),
      http.get('*/api/ingredients', ({ request }) => {
        const q = new URL(request.url).searchParams.get('q');
        const found = q ? ingredients.filter((i) => i.name.includes(q)) : ingredients;
        return HttpResponse.json<IngredientList>({ ingredients: found });
      }),
    );
    return { household, puts };
  }

  it('CA-12.5: shows the household allergies with their catalog names', async () => {
    serveAllergies(['egg']);
    await renderApp('/settings');
    expect(await screen.findByRole('button', { name: 'Quitar la alergia a huevo' })).toBeOnTheScreen();
  });

  it('CA-12.5: adding and removing an allergy saves it for the whole household', async () => {
    const { puts } = serveAllergies(['egg']);
    await renderApp('/settings');
    await screen.findByRole('button', { name: 'Quitar la alergia a huevo' });
    await fireEvent.changeText(screen.getByLabelText('Añadir una alergia'), 'gamba');
    await fireEvent.press(
      within(await screen.findByLabelText('Ingredientes del catálogo')).getByRole('button', {
        name: 'gamba',
      }),
    );
    expect(await screen.findByRole('button', { name: 'Quitar la alergia a gamba' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Quitar la alergia a huevo' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Quitar la alergia a huevo' })).not.toBeOnTheScreen(),
    );
    expect(puts).toEqual([['egg', 'shrimp'], ['shrimp']]);
  });

  it('CA-12.5: another device of the household sees the same allergies, unlike the fridge', async () => {
    const { household } = serveAllergies([]);
    await renderApp('/settings');
    expect(await screen.findByText('No hay ninguna alergia marcada.')).toBeOnTheScreen();
    household.ids = ['egg'];
    // Otro dispositivo (otro almacén, sin nada guardado) abre los ajustes en inglés.
    await renderApp('/settings', { language: 'en' });
    expect(await screen.findByRole('button', { name: 'Remove the allergy to huevo' })).toBeOnTheScreen();
  });
});
