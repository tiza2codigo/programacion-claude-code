import { fireEvent, screen, testRouter, waitFor, within } from 'expo-router/testing-library';
import { http, HttpResponse } from 'msw';
import type { RecipeDetail, RecipeList } from '@recetario/client';
import { recipeDetail, recipes } from '@recetario/client/mocks/fixtures';
import { renderApp } from '../test/render.tsx';
import { server } from '../test/server.ts';

/** Devuelve `result` y apunta los parámetros de cada petición al catálogo. */
function serveRecipes(result: (params: URLSearchParams) => RecipeList['recipes'] = () => recipes) {
  const calls: URLSearchParams[] = [];
  server.use(
    http.get('*/api/recipes', ({ request }) => {
      const params = new URL(request.url).searchParams;
      calls.push(params);
      return HttpResponse.json<RecipeList>({ recipes: result(params) });
    }),
  );
  return calls;
}

const byId = (id: string) => {
  const recipe = recipes.find((r) => r.id === id);
  if (!recipe) throw new Error(`${id} no está en data/`);
  return recipe;
};

describe('CatalogScreen', () => {
  it('CA-01.1: shows the 120 recipes with title, time, difficulty and tags in Spanish', async () => {
    serveRecipes();
    await renderApp('/catalog');
    expect(await screen.findByText('120 recetas')).toBeOnTheScreen();
    // La lista es virtual: se comprueba la primera receta que llega.
    const first = recipes[0]!;
    expect(screen.getByText(first.title)).toBeOnTheScreen();
    const difficulty = { easy: 'Fácil', medium: 'Media', hard: 'Difícil' }[first.difficulty];
    expect(
      screen.getAllByText(`${first.time_minutes} min · ${difficulty}`).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText('Vegetariana').length).toBeGreaterThan(0);
  });

  it('CA-01.1: shows the labels in English and the titles as in data/ (R1, R2)', async () => {
    serveRecipes();
    await renderApp('/catalog', { language: 'en' });
    expect(await screen.findByText('120 recipes')).toBeOnTheScreen();
    expect(screen.getByText(recipes[0]!.title)).toBeOnTheScreen();
    expect(screen.getAllByText('Vegetarian').length).toBeGreaterThan(0);
  });

  it('CA-01.2: sends the search text to the API', async () => {
    const calls = serveRecipes();
    await renderApp('/catalog');
    await screen.findByText('120 recetas');
    await fireEvent.changeText(screen.getByLabelText('Buscar por título'), 'arroz');
    await waitFor(() => expect(calls.at(-1)?.get('q')).toBe('arroz'));
  });

  it('CA-01.3: sends «Vegana» and «Sin gluten» together and shows what the API returns', async () => {
    const both = recipes.filter((r) => r.tags.includes('vegan') && r.tags.includes('gluten-free'));
    const calls = serveRecipes((params) => (params.getAll('tags').length === 2 ? both : recipes));
    await renderApp('/catalog');
    await screen.findByText('120 recetas');
    const tags = screen.getByLabelText('Etiquetas');
    await fireEvent.press(within(tags).getByRole('checkbox', { name: 'Vegana' }));
    await fireEvent.press(within(tags).getByRole('checkbox', { name: 'Sin gluten' }));
    expect(
      await screen.findByText(`${both.length} ${both.length === 1 ? 'receta' : 'recetas'}`),
    ).toBeOnTheScreen();
    expect(calls.at(-1)?.getAll('tags')).toEqual(['vegan', 'gluten-free']);
    expect(within(tags).getByRole('checkbox', { name: 'Vegana' })).toBeChecked();
  });

  it('CA-01.4: sends the maximum time of 30 minutes', async () => {
    const calls = serveRecipes();
    await renderApp('/catalog');
    await screen.findByText('120 recetas');
    const picker = screen.getByLabelText('Tiempo máximo');
    await fireEvent.press(within(picker).getByRole('radio', { name: '30 min' }));
    await waitFor(() => expect(calls.at(-1)?.get('max_minutes')).toBe('30'));
  });

  it('CA-01.5: shows «No hay recetas con estos filtros» and lets me clear them', async () => {
    const calls = serveRecipes((params) => (params.get('q') ? [] : recipes));
    await renderApp('/catalog');
    await screen.findByText('120 recetas');
    await fireEvent.changeText(screen.getByLabelText('Buscar por título'), 'ninguna');
    expect(await screen.findByText('No hay recetas con estos filtros')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(await screen.findByText('120 recetas')).toBeOnTheScreen();
    expect(calls.at(-1)?.toString()).toBe('');
    expect(screen.getByLabelText('Buscar por título')).toHaveDisplayValue('');
  });

  it('CA-01.5: shows the empty message and the option in English', async () => {
    serveRecipes((params) => (params.get('q') ? [] : recipes));
    await renderApp('/catalog', { language: 'en' });
    await screen.findByText('120 recipes');
    await fireEvent.changeText(screen.getByLabelText('Search by title'), 'nothing');
    expect(await screen.findByText('No recipes match these filters')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeOnTheScreen();
  });

  it('CA-12.1: shows the 95 recipes the API returns with the egg allergy', async () => {
    const withoutEgg = recipes.filter((r) => !recipeDetail(r.id)?.ingredients.some((i) => i.ingredient_id === 'egg'));
    serveRecipes(() => withoutEgg);
    await renderApp('/catalog');
    expect(await screen.findByText('95 recetas')).toBeOnTheScreen();
    expect(screen.queryByText('Tortilla de patata')).not.toBeOnTheScreen();
  });

  it('CA-02.2: opens a recipe from the catalog and goes back keeping the filters', async () => {
    serveRecipes((params) => (params.get('q') ? [byId('r034')] : recipes));
    const app = await renderApp('/catalog');
    await screen.findByText('120 recetas');
    await fireEvent.changeText(screen.getByLabelText('Buscar por título'), 'guiso');
    await fireEvent.press(await screen.findByText('Guiso de pollo'));
    expect(await screen.findByRole('header', { name: 'Guiso de pollo' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/recipe/r034');
    await testRouter.back('/catalog');
    expect(await screen.findByText('1 receta')).toBeOnTheScreen();
    expect(screen.getByLabelText('Buscar por título')).toHaveDisplayValue('guiso');
  });
});

describe('RecipeScreen', () => {
  /** Receta escalada que devolvería la API, apuntando los parámetros de cada petición. */
  function serveRecipe(scale: (servings: number) => RecipeDetail) {
    const calls: URLSearchParams[] = [];
    server.use(
      http.get('*/api/recipes/:id', ({ request }) => {
        const params = new URL(request.url).searchParams;
        calls.push(params);
        return HttpResponse.json(scale(Number(params.get('servings') ?? 6)));
      }),
    );
    return calls;
  }

  const stew = recipeDetail('r034')!;
  const scaled = (servings: number, missing: string[] = []): RecipeDetail => ({
    ...stew,
    servings,
    ingredients: stew.ingredients.map((i) => ({
      ...i,
      quantity: (i.quantity * servings) / stew.servings,
      ...(missing.length > 0 && { missing: missing.includes(i.ingredient_id) }),
    })),
  });

  it('CA-02.1: shows «Guiso de pollo» for the 2 servings of the plan, with 250 g of chicken', async () => {
    const calls = serveRecipe((servings) => scaled(servings));
    await renderApp('/recipe/r034');
    expect(await screen.findByText(/^pollo 250 g/)).toBeOnTheScreen();
    expect(calls.at(-1)?.get('servings')).toBe('2');
  });

  it('CA-02.2: shows the ingredients with translated units and the steps in order', async () => {
    serveRecipe((servings) => scaled(servings));
    await renderApp('/recipe/r034', { language: 'en' });
    await screen.findByRole('header', { name: 'Guiso de pollo' });
    const ingredients = screen.getByLabelText('Ingredients');
    expect(within(ingredients).getByText(/^pollo 250 g/)).toBeOnTheScreen();
    const steps = within(screen.getByLabelText('Steps')).getAllByText(/^\d+\. /);
    expect(steps.map((step) => step.props.children[2])).toEqual(stew.steps);
  });

  it('CA-02.3: marks the basic ingredients as basic', async () => {
    serveRecipe((servings) => scaled(servings));
    await renderApp('/recipe/r034');
    await screen.findByRole('header', { name: 'Guiso de pollo' });
    const basics = stew.ingredients.filter((i) => i.is_basic);
    expect(basics.length).toBeGreaterThan(0);
    expect(screen.getAllByText(' Básico')).toHaveLength(basics.length);
  });

  it('CA-02.4: asks the API again for the new servings when I change them', async () => {
    const calls = serveRecipe((servings) => scaled(servings));
    await renderApp('/recipe/r034');
    await screen.findByText(/^pollo 250 g/);
    await fireEvent.press(screen.getByRole('button', { name: 'Una ración más' }));
    expect(await screen.findByText(/^pollo 375 g/)).toBeOnTheScreen();
    expect(calls.at(-1)?.get('servings')).toBe('3');
  });

  it('CA-11.7: sends the session fridge and marks the missing ingredients', async () => {
    const calls = serveRecipe((servings) => scaled(servings, ['chicken']));
    server.use(
      http.get('*/api/recipes', () => HttpResponse.json<RecipeList>({ recipes: [byId('r034')] })),
      http.post('*/api/matches', () =>
        HttpResponse.json({ possible: [], almost: [{ recipe: byId('r034'), missing: [{ ingredient_id: 'chicken', name: 'pollo' }] }] }),
      ),
      http.get('*/api/ingredients', () =>
        HttpResponse.json({ ingredients: [{ id: 'onion', name: 'cebolla', category: 'produce', unit: 'g', is_basic: false }] }),
      ),
    );
    await renderApp('/fridge');
    await fireEvent.press(await screen.findByRole('button', { name: 'Escribir ingredientes a mano' }));
    await fireEvent.changeText(screen.getByLabelText('Añadir ingrediente'), 'ceb');
    await fireEvent.press(await screen.findByRole('button', { name: 'cebolla' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Buscar recetas' }));
    await fireEvent.press(await screen.findByText('Guiso de pollo'));
    expect(await screen.findByText(' Falta')).toBeOnTheScreen();
    expect(calls.at(-1)?.getAll('fridge')).toEqual(['onion']);
  });

  it('CA-11.7: marks the missing ingredients in English', async () => {
    serveRecipe((servings) => scaled(servings, ['chicken']));
    await renderApp('/recipe/r034', { language: 'en' });
    expect(await screen.findByText(' Missing')).toBeOnTheScreen();
  });

  it('CA-02.2: shows a message when the recipe does not exist', async () => {
    await renderApp('/recipe/r999');
    expect(await screen.findByText('No encontramos esta receta')).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: 'Volver al catálogo' })).toBeOnTheScreen();
  });
});
