import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { http, HttpResponse, delay } from 'msw';
import type {
  DetectResponse,
  Ingredient,
  IngredientList,
  Matches,
  MatchesRequest,
  ResolveRequest,
  ResolveResponse,
} from '@recetario/client';
import { ingredients } from '@recetario/client/mocks/fixtures';
import { discardPhoto, pickPhoto, type PickResult } from '../photo.ts';
import { detectedNames, fridgeMatches, resolvedIngredients } from '../test/data.ts';
import { BASE_URL, deviceEntries, renderApp } from '../test/render.tsx';
import { recordRequests, server } from '../test/server.ts';

// La cámara y la galería son del sistema: se simulan. Una foto es solo una ruta en la caché de la
// app; en los tests no hay ninguna foto real (D21).
jest.mock('../photo.ts', () => ({ pickPhoto: jest.fn(), discardPhoto: jest.fn() }));

const PHOTO_URI = 'file:///data/user/0/com.example.recetario/cache/ImagePicker/fridge.jpg';
const picked: PickResult = {
  status: 'picked',
  photo: { uri: PHOTO_URI, name: 'fridge.jpg', type: 'image/jpeg' },
};
const mockedPick = jest.mocked(pickPhoto);
const mockedDiscard = jest.mocked(discardPhoto);

beforeEach(() => {
  mockedPick.mockReset().mockResolvedValue(picked);
  mockedDiscard.mockReset();
});

const byId = (id: string): Ingredient => {
  const found = ingredients.find((i) => i.id === id);
  if (!found) throw new Error(`${id} no está en data/`);
  return found;
};

/** Lo que propone la API al escribir cada texto (CA-10.2). */
const searchResults: Record<string, string[]> = {
  cala: ['zucchini', 'pumpkin'],
  pan: ['bread'],
  lech: ['lettuce', 'milk'],
};

type Calls = {
  detect: string[];
  resolve: ResolveRequest[];
  matches: MatchesRequest[];
  search: string[];
  all: string[];
};

/** Fija lo que ve el modelo, cómo lo resuelve la API y las recetas, y registra las peticiones. */
function serveFridge({
  detect = () => HttpResponse.json<DetectResponse>({ names: detectedNames }),
  resolve = resolvedIngredients,
  matches = fridgeMatches,
}: {
  detect?: (call: number) => Response | Promise<Response>;
  resolve?: ResolveResponse;
  matches?: Matches;
} = {}): Calls {
  const calls: Calls = { detect: [], resolve: [], matches: [], search: [], all: recordRequests() };
  server.use(
    http.post('*/vision/detect', ({ request }) => {
      calls.detect.push(request.url);
      return detect(calls.detect.length);
    }),
    http.post('*/api/ingredients/resolve', async ({ request }) => {
      calls.resolve.push((await request.json()) as ResolveRequest);
      return HttpResponse.json(resolve);
    }),
    http.post('*/api/matches', async ({ request }) => {
      calls.matches.push((await request.json()) as MatchesRequest);
      return HttpResponse.json(matches);
    }),
    http.get('*/api/ingredients', ({ request }) => {
      const q = new URL(request.url).searchParams.get('q') ?? '';
      calls.search.push(q);
      return HttpResponse.json<IngredientList>({ ingredients: (searchResults[q] ?? []).map(byId) });
    }),
  );
  return calls;
}

async function takePhoto(language: 'es' | 'en' = 'es') {
  const app = await renderApp('/fridge', { language });
  await fireEvent.press(
    await screen.findByRole('button', { name: language === 'es' ? 'Hacer una foto' : 'Take a photo' }),
  );
  return app;
}

const detectedList = () => within(screen.getByLabelText('Ingredientes detectados'));
const listed = (label: string) =>
  within(screen.getByLabelText(label))
    .getAllByRole('button')
    .map((b) => b.props.accessibilityLabel as string);

describe('FridgeScreen', () => {
  it('CA-09.1: sends the photo only to the vision service of the home server and shows progress', async () => {
    const calls = serveFridge({
      detect: async () => {
        await delay(300);
        return HttpResponse.json<DetectResponse>({ names: detectedNames });
      },
    });
    await takePhoto();
    expect(await screen.findByLabelText('Analizando la foto…')).toBeOnTheScreen();
    expect(await screen.findByLabelText('Ingredientes detectados')).toBeOnTheScreen();
    expect(mockedPick).toHaveBeenCalledWith('camera');
    expect(calls.detect).toEqual([`${BASE_URL}/vision/detect`]);
    // RNF-1: durante el análisis, todas las peticiones van al servidor de casa configurado.
    expect(calls.all.every((url) => url.startsWith(`${BASE_URL}/`))).toBe(true);
  });

  it('CA-09.1: the photo can also come from the gallery, with the progress in English', async () => {
    serveFridge({
      detect: async () => {
        await delay(300);
        return HttpResponse.json<DetectResponse>({ names: detectedNames });
      },
    });
    await renderApp('/fridge', { language: 'en' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Choose from gallery' }));
    expect(await screen.findByLabelText('Analyzing the photo…')).toBeOnTheScreen();
    expect(await screen.findByLabelText('Detected ingredients')).toBeOnTheScreen();
    expect(mockedPick).toHaveBeenCalledWith('gallery');
  });

  it('CA-09.2, CA-09.3, CA-09.4: shows the catalog names that the API resolves, without basics or repeats', async () => {
    const calls = serveFridge();
    await takePhoto();
    await screen.findByLabelText('Ingredientes detectados');
    expect(calls.resolve).toEqual([{ names: detectedNames }]);
    expect(listed('Ingredientes detectados')).toEqual([
      'Quitar lechuga',
      'Quitar tomate',
      'Quitar naranja',
      'Quitar vinagre',
    ]);
  });

  it('CA-09.5: the temporary photo is deleted after the analysis, also when it fails', async () => {
    serveFridge();
    await takePhoto();
    await screen.findByLabelText('Ingredientes detectados');
    expect(mockedDiscard).toHaveBeenCalledWith(PHOTO_URI);

    mockedDiscard.mockReset();
    serveFridge({ detect: () => HttpResponse.json({ detail: { code: 'vision_timeout' } }, { status: 504 }) });
    await fireEvent.press(screen.getByRole('button', { name: 'Hacer una foto' }));
    expect(await screen.findByText('El servicio de visión no ha podido analizar la foto.')).toBeOnTheScreen();
    expect(mockedDiscard).toHaveBeenCalledWith(PHOTO_URI);
    // Nada de la foto ni de la nevera queda en el dispositivo (R5).
    expect(Object.keys(await deviceEntries()).sort()).toEqual(
      ['recetario.language', 'recetario.serverUrl'].sort(),
    );
  });

  it('CA-09.6: when vision times out, shows an error and «Reintentar» opens the camera again', async () => {
    serveFridge({
      detect: (call) =>
        call === 1
          ? HttpResponse.json({ detail: { code: 'vision_timeout' } }, { status: 504 })
          : HttpResponse.json<DetectResponse>({ names: detectedNames }),
    });
    await takePhoto();
    expect(await screen.findByText('El servicio de visión no ha podido analizar la foto.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Escribir ingredientes a mano' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByLabelText('Ingredientes detectados')).toBeOnTheScreen();
    expect(mockedPick.mock.calls).toEqual([['camera'], ['camera']]);
  });

  it('CA-09.6: when vision is down, shows the error in English with «Retry» and «Type ingredients by hand»', async () => {
    serveFridge({ detect: () => HttpResponse.error() });
    await takePhoto('en');
    expect(await screen.findByText("The vision service couldn't analyze the photo.")).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Type ingredients by hand' })).toBeOnTheScreen();
  });

  it('CA-09.7: when nothing from the catalog is recognised, says so and goes to the correction with an empty list', async () => {
    serveFridge({ resolve: { ingredients: [] } });
    await takePhoto();
    expect(await screen.findByText('No he reconocido ningún ingrediente')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Ingredientes detectados' })).toBeOnTheScreen();
    expect(screen.getByText('Todavía no hay ingredientes. Añade los que tengas.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Añadir ingrediente')).toBeOnTheScreen();
  });

  it('CA-09.7: when the model sees nothing, says so in English without asking the API', async () => {
    const calls = serveFridge({ detect: () => HttpResponse.json<DetectResponse>({ names: [] }) });
    await takePhoto('en');
    expect(await screen.findByText("I didn't recognize any ingredient")).toBeOnTheScreen();
    expect(calls.resolve).toEqual([]);
  });

  it('D16: without camera permission, says so and the gallery and the manual list still work', async () => {
    mockedPick.mockResolvedValueOnce({ status: 'denied' });
    await takePhoto();
    expect(
      await screen.findByText(/La app no tiene permiso para usar la cámara/),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Elegir de la galería' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Escribir ingredientes a mano' })).toBeEnabled();
  });
});

describe('FridgeScreen · correction (HU-10) and recipes (HU-11)', () => {
  it('CA-10.1: removing «lechuga» takes it off the list and out of the search', async () => {
    const calls = serveFridge();
    await takePhoto();
    await fireEvent.press(await screen.findByRole('button', { name: 'Quitar lechuga' }));
    expect(detectedList().queryByRole('button', { name: 'Quitar lechuga' })).not.toBeOnTheScreen();
    expect(calls.matches).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: 'Buscar recetas' }));
    await screen.findByRole('header', { name: 'Recetas posibles' });
    expect(calls.matches).toEqual([{ fridge: ['tomato', 'orange', 'vinegar'] }]);
  });

  it('CA-10.2: typing «cala» proposes the catalog ingredients the API finds and adds the chosen one', async () => {
    const calls = serveFridge();
    await takePhoto();
    await screen.findByLabelText('Ingredientes detectados');
    await fireEvent.changeText(screen.getByLabelText('Añadir ingrediente'), 'cala');
    const suggestions = within(await screen.findByLabelText('Ingredientes del catálogo'));
    expect(suggestions.getAllByRole('button').map((b) => b.props.accessibilityLabel ?? null)).toHaveLength(2);
    expect(suggestions.getByRole('button', { name: 'calabacín' })).toBeOnTheScreen();
    expect(suggestions.getByRole('button', { name: 'calabaza' })).toBeOnTheScreen();
    await fireEvent.press(suggestions.getByRole('button', { name: 'calabaza' }));
    expect(detectedList().getByRole('button', { name: 'Quitar calabaza' })).toBeOnTheScreen();
    expect(calls.search).toContain('cala');
  });

  it('CA-10.2: only catalog ingredients can be added, in English too', async () => {
    serveFridge();
    await takePhoto('en');
    await screen.findByLabelText('Detected ingredients');
    await fireEvent.changeText(screen.getByLabelText('Add ingredient'), 'xyz');
    expect(await screen.findByText('No catalog ingredient contains “xyz”')).toBeOnTheScreen();
  });

  it('CA-10.3: adding an ingredient that is already on the list does not duplicate it', async () => {
    serveFridge();
    await takePhoto();
    await screen.findByLabelText('Ingredientes detectados');
    await fireEvent.changeText(screen.getByLabelText('Añadir ingrediente'), 'lech');
    await fireEvent.press(
      within(await screen.findByLabelText('Ingredientes del catálogo')).getByRole('button', {
        name: 'lechuga',
      }),
    );
    expect(detectedList().getAllByRole('button', { name: 'Quitar lechuga' })).toHaveLength(1);
  });

  it('CA-10.4: «Buscar recetas» keeps the corrected list as the session fridge, only in memory', async () => {
    serveFridge();
    const shopping: string[][] = [];
    server.use(
      http.post('*/api/shopping-list', async ({ request }) => {
        shopping.push(((await request.json()) as { fridge: string[] }).fridge);
        return HttpResponse.json({ groups: [], removed_by_fridge: 0 });
      }),
    );
    await takePhoto();
    await fireEvent.press(await screen.findByRole('button', { name: 'Quitar vinagre' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Buscar recetas' }));
    await screen.findByRole('header', { name: 'Recetas posibles' });
    await fireEvent.press(screen.getByLabelText('Compra'));
    await waitFor(() => expect(shopping.at(-1)).toEqual(['lettuce', 'tomato', 'orange']));
    expect(JSON.stringify(await deviceEntries())).not.toContain('lettuce');
  });

  it('CA-10.5: «Escribir ingredientes a mano» opens the same screen with an empty list, without a photo', async () => {
    serveFridge();
    await renderApp('/fridge');
    await fireEvent.press(await screen.findByRole('button', { name: 'Escribir ingredientes a mano' }));
    expect(screen.getByRole('header', { name: 'Ingredientes de la nevera' })).toBeOnTheScreen();
    expect(screen.getByText('Todavía no hay ingredientes. Añade los que tengas.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Buscar recetas' })).toBeDisabled();
    expect(mockedPick).not.toHaveBeenCalled();
  });

  it('CA-10.5: when the vision service is not available, «Type ingredients by hand» opens the empty list', async () => {
    serveFridge({ detect: () => HttpResponse.json({ detail: { code: 'ollama_down' } }, { status: 503 }) });
    await takePhoto('en');
    await fireEvent.press(await screen.findByRole('button', { name: 'Type ingredients by hand' }));
    expect(screen.getByRole('header', { name: 'Fridge ingredients' })).toBeOnTheScreen();
    expect(screen.queryByText("The vision service couldn't analyze the photo.")).not.toBeOnTheScreen();
  });

  it('CA-11.2, CA-11.3: shows the possible recipes first and then «Te falta poco» with what is missing', async () => {
    serveFridge();
    await takePhoto();
    await fireEvent.press(await screen.findByRole('button', { name: 'Buscar recetas' }));
    const possible = within(await screen.findByLabelText('Recetas posibles'));
    expect(possible.getByText('Ensalada de naranja')).toBeOnTheScreen();
    const almost = within(screen.getByLabelText('Te falta poco'));
    expect(almost.getByText('Falta: pan')).toBeOnTheScreen();
    expect(almost.getByText('Falta: huevo y calabacín')).toBeOnTheScreen();
    const headers = screen.getAllByRole('header').map((h) => h.props.children);
    expect(headers.indexOf('Recetas posibles')).toBeLessThan(headers.indexOf('Te falta poco'));
  });

  it('CA-11.3: shows the sections and what is missing in English', async () => {
    serveFridge();
    await takePhoto('en');
    await fireEvent.press(await screen.findByRole('button', { name: 'Find recipes' }));
    expect(await screen.findByRole('header', { name: 'Recipes you can make' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Almost there' })).toBeOnTheScreen();
    expect(screen.getByText('Missing: huevo and calabacín')).toBeOnTheScreen();
  });

  it('CA-11.4: keeps the order in which the API sorts each section', async () => {
    serveFridge();
    await takePhoto();
    await fireEvent.press(await screen.findByRole('button', { name: 'Buscar recetas' }));
    const almost = within(await screen.findByLabelText('Te falta poco'));
    const titles = fridgeMatches.almost.map((m) => m.recipe.title);
    const shown = almost
      .getAllByRole('link')
      .map((link) => titles.find((title) => within(link).queryByText(title)));
    expect(shown).toEqual(titles);
  });

  it('CA-11.6: says that no catalog recipe comes out with what there is, and the list can still be corrected', async () => {
    serveFridge({ matches: { possible: [], almost: [] } });
    await takePhoto();
    await fireEvent.press(await screen.findByRole('button', { name: 'Buscar recetas' }));
    expect(
      await screen.findByText('Con lo que hay no sale ninguna receta del catálogo'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Quitar lechuga' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Añadir ingrediente')).toBeOnTheScreen();
  });

  it('CA-11.6: says it in English', async () => {
    serveFridge({ matches: { possible: [], almost: [] } });
    await takePhoto('en');
    await fireEvent.press(await screen.findByRole('button', { name: 'Find recipes' }));
    expect(
      await screen.findByText("There's no catalog recipe you can make with what you have"),
    ).toBeOnTheScreen();
  });

  it('CA-11.7: opens a recipe of the results', async () => {
    serveFridge();
    const app = await takePhoto();
    await fireEvent.press(await screen.findByRole('button', { name: 'Buscar recetas' }));
    await fireEvent.press(await screen.findByText('Ensalada de naranja'));
    await screen.findByRole('header', { name: 'Ensalada de naranja' });
    expect(app.getPathname()).toBe('/recipe/r004');
  });
});
