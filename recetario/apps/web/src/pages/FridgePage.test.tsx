import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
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
import { detectedNames, fridgeMatches, resolvedIngredients } from '../test/data.ts';
import { BASE_URL, renderApp } from '../test/render.tsx';
import { server } from '../test/server.ts';

/** Imagen generada en el test: solo la cabecera de un JPEG, sin ninguna foto real. */
const photo = () =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])], 'nevera.jpg', {
    type: 'image/jpeg',
  });

type Calls = {
  detect: { url: string; image: FormDataEntryValue | null }[];
  resolve: ResolveRequest[];
  matches: MatchesRequest[];
  search: string[];
  shopping: { fridge: string[] }[];
};

/** Fija lo que ve el modelo, cómo lo resuelve la API y las recetas, y registra las peticiones. */
function serveFridge({
  detect = () => HttpResponse.json<DetectResponse>({ names: detectedNames }),
  resolve = resolvedIngredients,
  matches = fridgeMatches,
  search = searchResults,
}: {
  detect?: (call: number) => Response | Promise<Response>;
  resolve?: ResolveResponse;
  matches?: Matches;
  search?: Record<string, string[]>;
} = {}): Calls {
  const calls: Calls = { detect: [], resolve: [], matches: [], search: [], shopping: [] };
  server.use(
    http.post('*/vision/detect', async ({ request }) => {
      const form = await request.formData();
      calls.detect.push({ url: request.url, image: form.get('image') });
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
      return HttpResponse.json<IngredientList>({ ingredients: (search[q] ?? []).map(byId) });
    }),
    http.post('*/api/shopping-list', async ({ request }) => {
      calls.shopping.push((await request.json()) as { fridge: string[] });
      return HttpResponse.json({ groups: [], removed_by_fridge: 0 });
    }),
  );
  return calls;
}

async function upload(language: 'es' | 'en' = 'es') {
  const user = userEvent.setup();
  const app = renderApp(language, '/fridge');
  const label = language === 'es' ? 'Foto de la nevera' : 'Fridge photo';
  await user.upload(screen.getByLabelText(label), photo());
  return { user, ...app };
}

const byId = (id: string): Ingredient => {
  const found = ingredients.find((ingredient) => ingredient.id === id);
  if (!found) throw new Error(`${id} no está en data/`);
  return found;
};

/** Lo que responde la API a cada texto del buscador, en su orden (CA-10.2). */
const searchResults: Record<string, string[]> = {
  c: ['onion', 'zucchini', 'pumpkin'],
  ca: ['zucchini', 'pumpkin', 'cod'],
  cal: ['zucchini', 'pumpkin', 'cod'],
  cala: ['zucchini', 'pumpkin', 'cod'],
  t: ['tomato', 'tomato_sauce'],
  to: ['tomato', 'tomato_sauce'],
  tom: ['tomato', 'tomato_sauce'],
  toma: ['tomato', 'tomato_sauce'],
};

/** Nombres de la lista que se corrige, en orden. */
const listed = (section: string) =>
  within(screen.getByRole('region', { name: section }))
    .queryAllByRole('listitem')
    .map((li) => li.firstElementChild?.textContent);

/** Confirma la lista y espera a las recetas (CA-10.4). */
async function confirmList(user: ReturnType<typeof userEvent.setup>, language: 'es' | 'en' = 'es') {
  await user.click(
    await screen.findByRole('button', { name: language === 'es' ? 'Buscar recetas' : 'Find recipes' }),
  );
}

/** Una entrada por receta (sin los `<li>` de sus etiquetas). */
const recipeItems = (section: string) =>
  Array.from(screen.getByRole('list', { name: section }).children) as HTMLElement[];

const recipeLinks = (section: string) =>
  within(screen.getByRole('list', { name: section }))
    .getAllByRole('link')
    .map((link) => link.textContent);

describe('FridgePage', () => {
  it('CA-09.1: sends the photo only to the vision service of the home server and shows progress', async () => {
    let release!: () => void;
    const answered = new Promise<void>((resolve) => (release = resolve));
    const calls = serveFridge({
      detect: async () => {
        await answered;
        return HttpResponse.json<DetectResponse>({ names: detectedNames });
      },
    });
    await upload('es');

    expect(await screen.findByRole('progressbar', { name: 'Analizando la foto…' })).toBeInTheDocument();
    expect(screen.getByLabelText('Foto de la nevera')).toBeDisabled();
    release();

    await screen.findByRole('heading', { name: 'Ingredientes detectados' });
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(calls.detect).toHaveLength(1);
    expect(calls.detect[0]!.url).toBe(`${BASE_URL}/vision/detect`);
    const image = calls.detect[0]!.image as File;
    expect(image.type).toBe('image/jpeg');
    expect(image.size).toBe(6);
  });

  it('CA-09.1: shows the progress message in English', async () => {
    let release!: () => void;
    const answered = new Promise<void>((resolve) => (release = resolve));
    serveFridge({
      detect: async () => {
        await answered;
        return HttpResponse.json<DetectResponse>({ names: detectedNames });
      },
    });
    await upload('en');
    expect(await screen.findByRole('progressbar', { name: 'Analyzing the photo…' })).toBeInTheDocument();
    release();
    await screen.findByRole('heading', { name: 'Detected ingredients' });
  });

  it('CA-09.2: shows the catalog names that the API resolves from the names the model sees', async () => {
    const calls = serveFridge();
    await upload('es');
    await screen.findByRole('button', { name: 'Quitar lechuga' });
    expect(calls.resolve).toEqual([{ names: detectedNames }]);
    expect(listed('Ingredientes detectados')).toEqual([
      'lechuga',
      'tomate',
      'naranja',
      'vinagre',
    ]);
  });

  it('CA-09.3, CA-09.4: shows neither the basics nor the repeated ones that the API removes', async () => {
    serveFridge();
    await upload('en');
    await screen.findByRole('button', { name: 'Remove lechuga' });
    const names = listed('Detected ingredients');
    expect(names).not.toContain('aceite de oliva');
    expect(names.filter((name) => name === 'lechuga')).toHaveLength(1);
  });

  it('CA-11.2: searches recipes with the detected ingredients and r004 is among the possible ones', async () => {
    const calls = serveFridge();
    const { user } = await upload('es');
    await confirmList(user, 'es');
    await screen.findByRole('region', { name: 'Recetas posibles' });
    expect(calls.matches).toEqual([{ fridge: ['lettuce', 'tomato', 'orange', 'vinegar'] }]);
    expect(recipeLinks('Recetas posibles')).toEqual(['Ensalada de naranja']);
    expect(screen.getByRole('link', { name: 'Ensalada de naranja' })).toHaveAttribute(
      'href',
      '/catalog/r004',
    );
  });

  it('CA-11.3: shows the possible recipes first and then «Te falta poco» with what is missing', async () => {
    serveFridge();
    const { user } = await upload('es');
    await confirmList(user, 'es');
    await screen.findByRole('region', { name: 'Te falta poco' });
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Ingredientes detectados',
      'Recetas posibles',
      'Te falta poco',
    ]);
    const almost = recipeItems('Te falta poco');
    expect(almost.map((li) => within(li).getByRole('link').textContent)).toEqual([
      'Tostada de tomate',
      'Ensalada de garbanzo',
      'Tortilla de calabacín',
    ]);
    expect(within(almost[0]!).getByText('Falta: pan')).toBeInTheDocument();
    expect(within(almost[2]!).getByText('Falta: huevo y calabacín')).toBeInTheDocument();
    const [possible] = recipeItems('Recetas posibles');
    expect(within(possible!).queryByText(/^Falta/)).not.toBeInTheDocument();
  });

  it('CA-11.3: shows the sections and what is missing in English', async () => {
    serveFridge();
    const { user } = await upload('en');
    await confirmList(user, 'en');
    await screen.findByRole('region', { name: 'Almost there' });
    expect(recipeLinks('Recipes you can make')).toEqual(['Ensalada de naranja']);
    expect(screen.getByText('Missing: pan')).toBeInTheDocument();
    expect(screen.getByText('Missing: huevo and calabacín')).toBeInTheDocument();
  });

  it('CA-11.4: keeps the order in which the API sorts each section', async () => {
    const reversed: Matches = { ...fridgeMatches, almost: [...fridgeMatches.almost].reverse() };
    serveFridge({ matches: reversed });
    const { user } = await upload('es');
    await confirmList(user, 'es');
    await screen.findByRole('region', { name: 'Te falta poco' });
    expect(recipeLinks('Te falta poco')).toEqual([
      'Tortilla de calabacín',
      'Ensalada de garbanzo',
      'Tostada de tomate',
    ]);
  });

  it('CA-11.3: without possible recipes, says so and still shows «Te falta poco»', async () => {
    serveFridge({ matches: { possible: [], almost: fridgeMatches.almost } });
    const { user } = await upload('es');
    await confirmList(user, 'es');
    expect(
      await screen.findByText('Ninguna receta tiene todos sus ingredientes en la nevera.'),
    ).toBeInTheDocument();
    expect(recipeLinks('Te falta poco')).toHaveLength(3);
  });

  it('CA-11.6: says that no catalog recipe comes out with what there is', async () => {
    serveFridge({ matches: { possible: [], almost: [] } });
    const { user } = await upload('es');
    await confirmList(user, 'es');
    expect(
      await screen.findByText('Con lo que hay no sale ninguna receta del catálogo'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Te falta poco' })).not.toBeInTheDocument();
  });

  it('CA-11.6: says it in English', async () => {
    serveFridge({ matches: { possible: [], almost: [] } });
    const { user } = await upload('en');
    await confirmList(user, 'en');
    expect(
      await screen.findByText("There's no catalog recipe you can make with what you have"),
    ).toBeInTheDocument();
  });

  it('CA-09.7: when nothing from the catalog is recognised, says so and goes to the correction with an empty list', async () => {
    const calls = serveFridge({ resolve: { ingredients: [] } });
    await upload('es');
    expect(await screen.findByText('No he reconocido ningún ingrediente')).toBeInTheDocument();
    const section = screen.getByRole('region', { name: 'Ingredientes detectados' });
    expect(within(section).getByText('Todavía no hay ingredientes. Añade los que tengas.')).toBeInTheDocument();
    expect(within(section).getByRole('searchbox', { name: 'Añadir ingrediente' })).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Buscar recetas' })).toBeDisabled();
    expect(calls.matches).toEqual([]);
    expect(screen.queryByRole('heading', { name: 'Recetas posibles' })).not.toBeInTheDocument();
  });

  it('CA-09.7: when the model sees nothing, says so in English without asking the API', async () => {
    const calls = serveFridge({ detect: () => HttpResponse.json<DetectResponse>({ names: [] }) });
    await upload('en');
    expect(await screen.findByText("I didn't recognize any ingredient")).toBeInTheDocument();
    expect(listed('Detected ingredients')).toEqual([]);
    expect(calls.resolve).toEqual([]);
    expect(calls.matches).toEqual([]);
  });

  it('CA-09.6: when vision times out, shows an error and «Reintentar» sends the photo again', async () => {
    const calls = serveFridge({
      detect: (call) =>
        call === 1
          ? HttpResponse.json({ detail: { code: 'vision_timeout' } }, { status: 504 })
          : HttpResponse.json<DetectResponse>({ names: detectedNames }),
    });
    const { user } = await upload('es');
    const alert = await screen.findByRole('alert');
    expect(
      within(alert).getByText('El servicio de visión no ha podido analizar la foto.'),
    ).toBeInTheDocument();
    expect(
      within(alert).getByRole('button', { name: 'Escribir ingredientes a mano' }),
    ).toBeInTheDocument();

    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }));
    await screen.findByRole('region', { name: 'Ingredientes detectados' });
    expect(calls.detect).toHaveLength(2);
    expect((calls.detect[1]!.image as File).size).toBe(6);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('CA-09.6: when vision is down, shows the error in English with «Retry» and «Type ingredients by hand»', async () => {
    serveFridge({
      detect: () => HttpResponse.json({ detail: { code: 'ollama_down' } }, { status: 503 }),
    });
    await upload('en');
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText("The vision service couldn't analyze the photo.")).toBeInTheDocument();
    expect(within(alert).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(
      within(alert).getByRole('button', { name: 'Type ingredients by hand' }),
    ).toBeInTheDocument();
  });

  it('CA-09.5: after the analysis, nothing is stored on the device and the session fridge is untouched', async () => {
    serveFridge();
    const { storage, fridge } = await upload('es');
    await screen.findByRole('button', { name: 'Quitar lechuga' });
    expect(storage.entries()).toEqual({});
    expect(fridge.get()).toEqual([]);
    await waitFor(() => expect(screen.getByLabelText('Foto de la nevera')).toHaveValue(''));
  });
});

describe('FridgePage · correction (HU-10)', () => {
  const withMilk: ResolveResponse = { ingredients: ['lettuce', 'milk', 'tomato'].map(byId) };

  it('CA-10.1: removing «leche» takes it off the list and out of the search', async () => {
    const calls = serveFridge({ resolve: withMilk });
    const { user } = await upload('es');
    await screen.findByRole('button', { name: 'Quitar leche' });
    expect(listed('Ingredientes detectados')).toEqual(['lechuga', 'leche', 'tomate']);

    await user.click(screen.getByRole('button', { name: 'Quitar leche' }));
    expect(listed('Ingredientes detectados')).toEqual(['lechuga', 'tomate']);
    expect(screen.queryByText('leche')).not.toBeInTheDocument();

    await confirmList(user);
    await screen.findByRole('region', { name: 'Recetas posibles' });
    expect(calls.matches).toEqual([{ fridge: ['lettuce', 'tomato'] }]);
  });

  it('CA-10.1: any ingredient can be removed, in English too', async () => {
    serveFridge({ resolve: withMilk });
    const { user } = await upload('en');
    for (const name of ['lechuga', 'leche', 'tomate']) {
      await user.click(await screen.findByRole('button', { name: `Remove ${name}` }));
    }
    expect(listed('Detected ingredients')).toEqual([]);
    expect(screen.getByText('No ingredients yet. Add the ones you have.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Find recipes' })).toBeDisabled();
  });

  it('CA-10.1: recipes are only searched once the list is confirmed', async () => {
    const calls = serveFridge();
    await upload('es');
    await screen.findByRole('button', { name: 'Quitar lechuga' });
    expect(calls.matches).toEqual([]);
    expect(screen.queryByRole('heading', { name: 'Recetas posibles' })).not.toBeInTheDocument();
  });

  it('CA-10.2: typing «cala» proposes the catalog ingredients the API finds and adds the chosen one', async () => {
    const calls = serveFridge();
    const { user } = await upload('es');
    const box = await screen.findByRole('searchbox', { name: 'Añadir ingrediente' });
    await user.type(box, 'cala');

    const suggestions = await screen.findByRole('list', { name: 'Ingredientes del catálogo' });
    await waitFor(() =>
      expect(within(suggestions).getAllByRole('button').map((b) => b.textContent)).toEqual([
        'calabacín',
        'calabaza',
        'bacalao',
      ]),
    );
    expect(calls.search.at(-1)).toBe('cala');

    await user.click(within(suggestions).getByRole('button', { name: 'calabacín' }));
    expect(listed('Ingredientes detectados')).toEqual([
      'lechuga',
      'tomate',
      'naranja',
      'vinagre',
      'calabacín',
    ]);
    expect(box).toHaveValue('');
    expect(screen.queryByRole('list', { name: 'Ingredientes del catálogo' })).not.toBeInTheDocument();
  });

  it('CA-10.2: only catalog ingredients can be added, free text adds nothing', async () => {
    const calls = serveFridge();
    const { user } = await upload('es');
    const box = await screen.findByRole('searchbox', { name: 'Añadir ingrediente' });
    await user.type(box, 'dragón{Enter}');

    expect(
      await screen.findByText('Ningún ingrediente del catálogo contiene «dragón»'),
    ).toBeInTheDocument();
    expect(calls.search.at(-1)).toBe('dragón');
    expect(listed('Ingredientes detectados')).toEqual(['lechuga', 'tomate', 'naranja', 'vinagre']);
  });

  it('CA-10.2: shows the suggestions in English with the catalog names in Spanish', async () => {
    serveFridge();
    const { user } = await upload('en');
    await user.type(await screen.findByRole('searchbox', { name: 'Add ingredient' }), 'cala');
    const suggestions = await screen.findByRole('list', { name: 'Catalog ingredients' });
    expect(await within(suggestions).findByRole('button', { name: 'calabaza' })).toBeInTheDocument();
  });

  it('CA-10.3: adding an ingredient that is already on the list does not duplicate it', async () => {
    const calls = serveFridge();
    const { user } = await upload('es');
    const box = await screen.findByRole('searchbox', { name: 'Añadir ingrediente' });
    await user.type(box, 'toma');
    await user.click(await screen.findByRole('button', { name: 'tomate' }));
    expect(listed('Ingredientes detectados')).toEqual(['lechuga', 'tomate', 'naranja', 'vinagre']);

    // El mismo ingrediente nuevo dos veces: entra una sola vez.
    for (let i = 0; i < 2; i++) {
      await user.type(box, 'cala');
      await user.click(await screen.findByRole('button', { name: 'calabaza' }));
    }
    expect(listed('Ingredientes detectados')).toEqual([
      'lechuga',
      'tomate',
      'naranja',
      'vinagre',
      'calabaza',
    ]);

    await confirmList(user);
    await screen.findByRole('region', { name: 'Recetas posibles' });
    expect(calls.matches).toEqual([
      { fridge: ['lettuce', 'tomato', 'orange', 'vinegar', 'pumpkin'] },
    ]);
  });

  it('CA-10.4: «Buscar recetas» keeps the corrected list as the session fridge, only in memory', async () => {
    const calls = serveFridge({ resolve: withMilk });
    const { user, fridge, storage } = await upload('es');
    await user.click(await screen.findByRole('button', { name: 'Quitar leche' }));
    await user.type(screen.getByRole('searchbox', { name: 'Añadir ingrediente' }), 'cala');
    await user.click(await screen.findByRole('button', { name: 'calabacín' }));
    expect(fridge.get()).toEqual([]);

    await confirmList(user);
    await screen.findByRole('region', { name: 'Recetas posibles' });
    expect(fridge.get()).toEqual(['lettuce', 'tomato', 'zucchini']);
    expect(calls.matches).toEqual([{ fridge: ['lettuce', 'tomato', 'zucchini'] }]);
    expect(storage.entries()).toEqual({});

    // HU-07: la lista de la compra resta esa nevera.
    await user.click(screen.getByRole('link', { name: 'Compra' }));
    await waitFor(() =>
      expect(calls.shopping).toEqual([{ fridge: ['lettuce', 'tomato', 'zucchini'] }]),
    );
  });

  it('CA-10.4: confirming again replaces the session fridge with the new list', async () => {
    const calls = serveFridge();
    const { user, fridge } = await upload('en');
    await confirmList(user, 'en');
    await screen.findByRole('region', { name: 'Recipes you can make' });
    await user.click(screen.getByRole('button', { name: 'Remove naranja' }));
    // Hasta que se confirma, la nevera de la sesión no cambia.
    expect(fridge.get()).toEqual(['lettuce', 'tomato', 'orange', 'vinegar']);

    await confirmList(user, 'en');
    expect(fridge.get()).toEqual(['lettuce', 'tomato', 'vinegar']);
    await waitFor(() =>
      expect(calls.matches.at(-1)).toEqual({ fridge: ['lettuce', 'tomato', 'vinegar'] }),
    );
  });

  it('CA-10.5: «Escribir ingredientes a mano» opens the same screen with an empty list, without a photo', async () => {
    const calls = serveFridge();
    const user = userEvent.setup();
    const { fridge } = renderApp('es', '/fridge');
    await user.click(screen.getByRole('button', { name: 'Escribir ingredientes a mano' }));

    const section = screen.getByRole('region', { name: 'Ingredientes de la nevera' });
    expect(listed('Ingredientes de la nevera')).toEqual([]);
    expect(
      within(section).getByText('Todavía no hay ingredientes. Añade los que tengas.'),
    ).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Buscar recetas' })).toBeDisabled();
    expect(screen.queryByText('No he reconocido ningún ingrediente')).not.toBeInTheDocument();

    await user.type(within(section).getByRole('searchbox', { name: 'Añadir ingrediente' }), 'toma');
    await user.click(await screen.findByRole('button', { name: 'tomate' }));
    expect(listed('Ingredientes de la nevera')).toEqual(['tomate']);

    await confirmList(user);
    await screen.findByRole('region', { name: 'Recetas posibles' });
    expect(fridge.get()).toEqual(['tomato']);
    expect(calls.matches).toEqual([{ fridge: ['tomato'] }]);
    expect(calls.detect).toEqual([]);
  });

  it('CA-10.5: when the vision service is not available, «Type ingredients by hand» opens the empty list', async () => {
    serveFridge({
      detect: () => HttpResponse.json({ detail: { code: 'ollama_down' } }, { status: 503 }),
    });
    const { user } = await upload('en');
    const alert = await screen.findByRole('alert');
    await user.click(within(alert).getByRole('button', { name: 'Type ingredients by hand' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Fridge ingredients' })).toBeInTheDocument();
    expect(listed('Fridge ingredients')).toEqual([]);
    expect(screen.getByRole('searchbox', { name: 'Add ingredient' })).toBeInTheDocument();
  });
});

describe('FridgePage · published version, without vision service (D22)', () => {
  it('CA-10.5: does not offer the photo and opens the list to type by hand', async () => {
    const calls = serveFridge();
    const user = userEvent.setup();
    const { fridge } = renderApp('es', '/fridge', { vision: false });

    expect(
      screen.getByText(
        'Esta versión de la web no analiza fotos, porque el modelo de visión solo funciona en el servidor de casa. Escribe a mano los ingredientes que tienes.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Foto de la nevera')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Escribir ingredientes a mano' }),
    ).not.toBeInTheDocument();
    expect(listed('Ingredientes de la nevera')).toEqual([]);

    await user.type(screen.getByRole('searchbox', { name: 'Añadir ingrediente' }), 'toma');
    await user.click(await screen.findByRole('button', { name: 'tomate' }));
    await confirmList(user);
    await screen.findByRole('region', { name: 'Recetas posibles' });
    expect(fridge.get()).toEqual(['tomato']);
    expect(calls.matches).toEqual([{ fridge: ['tomato'] }]);
    expect(calls.detect).toEqual([]);
  });

  it('CA-10.5: says it in English and never calls the vision service', async () => {
    serveFridge();
    const requests: string[] = [];
    const record = ({ request }: { request: Request }) => void requests.push(request.url);
    server.events.on('request:start', record);
    try {
      renderApp('en', '/fridge', { vision: false });
      expect(
        screen.getByText(
          "This version of the website doesn't analyse photos, because the vision model only runs on the home server. Type in the ingredients you have.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText('Fridge photo')).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Fridge ingredients' })).toBeInTheDocument();
      expect(screen.getByRole('searchbox', { name: 'Add ingredient' })).toBeInTheDocument();
    } finally {
      server.events.removeListener('request:start', record);
    }
    expect(requests.filter((url) => new URL(url).pathname.startsWith('/vision'))).toEqual([]);
  });
});
