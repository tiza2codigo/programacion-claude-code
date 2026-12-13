import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { createFridgeStore, type RecipeDetail } from '@recetario/client';
import { recipeDetail } from '@recetario/client/mocks/fixtures';
import { renderApp } from '../test/render.tsx';
import { server } from '../test/server.ts';

/**
 * Simula la API de la receta: escala y marca ausentes como dice la especificación. Es la respuesta
 * del servidor en el test, no lógica de la web.
 */
function serveScaledRecipes() {
  const urls: URL[] = [];
  server.use(
    http.get('*/api/recipes/:id', ({ request, params }) => {
      const url = new URL(request.url);
      urls.push(url);
      const base = recipeDetail(String(params.id))!;
      const servings = Number(url.searchParams.get('servings') ?? base.recipe_servings);
      const fridge = url.searchParams.getAll('fridge');
      return HttpResponse.json<RecipeDetail>({
        ...base,
        servings,
        ingredients: base.ingredients.map((i) => ({
          ...i,
          quantity: (i.quantity * servings) / base.recipe_servings,
          missing: fridge.length === 0 ? null : !i.is_basic && !fridge.includes(i.ingredient_id),
        })),
      });
    }),
  );
  return urls;
}

const ingredientRow = (name: string) =>
  within(screen.getByRole('list', { name: /Ingredientes|Ingredients/ }))
    .getByText(name, { exact: true })
    .closest('li') as HTMLElement;

describe('RecipePage', () => {
  it('CA-02.1: shows «Guiso de pollo» for the 2 servings of the plan, with 250 g of chicken', async () => {
    const urls = serveScaledRecipes();
    renderApp('es', '/catalog/r034');
    expect(await screen.findByRole('heading', { level: 1, name: 'Guiso de pollo' })).toBeInTheDocument();
    expect(ingredientRow('pollo')).toHaveTextContent('pollo 250 g');
    expect(urls.at(-1)?.searchParams.get('servings')).toBe('2');
    expect(screen.getByRole('group', { name: 'Raciones' })).toHaveTextContent('2');
  });

  it('CA-02.2: shows the ingredients with their catalog name, translated units and the steps in order', async () => {
    serveScaledRecipes();
    renderApp('en', '/catalog/r034');
    await screen.findByRole('heading', { level: 1, name: 'Guiso de pollo' });
    expect(ingredientRow('aceite de oliva')).toHaveTextContent('1.5 tbsp');
    expect(ingredientRow('pimentón')).toHaveTextContent('0.5 tsp');
    expect(ingredientRow('caldo de verduras')).toHaveTextContent('320 ml');
    expect(screen.getByText(`${recipeDetail('r034')!.time_minutes} min`)).toBeInTheDocument();
    expect(screen.getByText('Medium', { exact: false })).toBeInTheDocument();
    const steps = within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem');
    expect(steps.map((s) => s.textContent)).toEqual(recipeDetail('r034')!.steps);
  });

  it('CA-02.3: marks the basic ingredients as basic', async () => {
    serveScaledRecipes();
    renderApp('es', '/catalog/r034');
    await screen.findByRole('heading', { level: 1, name: 'Guiso de pollo' });
    for (const name of ['aceite de oliva', 'pimentón', 'sal']) {
      expect(within(ingredientRow(name)).getByText('Básico')).toBeInTheDocument();
    }
    expect(within(ingredientRow('pollo')).queryByText('Básico')).not.toBeInTheDocument();
  });

  it('CA-02.4: recalculates every quantity when I change the servings', async () => {
    const urls = serveScaledRecipes();
    const user = userEvent.setup();
    renderApp('es', '/catalog/r034');
    await screen.findByRole('heading', { level: 1, name: 'Guiso de pollo' });
    await user.click(screen.getByRole('button', { name: 'Una ración más' }));
    expect(await screen.findByText('375 g')).toBeInTheDocument();
    expect(urls.at(-1)?.searchParams.get('servings')).toBe('3');
    expect(ingredientRow('patata')).toHaveTextContent('225 g');
    expect(ingredientRow('zanahoria')).toHaveTextContent('110 g');
  });

  it('CA-11.7: sends the session fridge and marks the missing ingredients', async () => {
    const urls = serveScaledRecipes();
    const fridge = createFridgeStore();
    fridge.set(['lettuce', 'tomato']);
    renderApp('es', '/catalog/r004', { fridge });
    await screen.findByRole('heading', { level: 1, name: 'Ensalada de naranja' });
    expect(urls.at(-1)?.searchParams.getAll('fridge')).toEqual(['lettuce', 'tomato']);
    expect(within(ingredientRow('naranja')).getByText('Falta')).toBeInTheDocument();
    expect(within(ingredientRow('vinagre')).getByText('Falta')).toBeInTheDocument();
    expect(within(ingredientRow('lechuga')).queryByText('Falta')).not.toBeInTheDocument();
    expect(within(ingredientRow('sal')).queryByText('Falta')).not.toBeInTheDocument();
  });

  it('CA-11.7: marks the missing ingredients in English', async () => {
    serveScaledRecipes();
    const fridge = createFridgeStore();
    fridge.set(['lettuce']);
    renderApp('en', '/catalog/r004', { fridge });
    await screen.findByRole('heading', { level: 1, name: 'Ensalada de naranja' });
    expect(within(ingredientRow('naranja')).getByText('Missing')).toBeInTheDocument();
    expect(within(ingredientRow('sal')).getByText('Basic')).toBeInTheDocument();
  });

  it('CA-02.2: shows a message when the recipe does not exist', async () => {
    renderApp('es', '/catalog/r999');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'No encontramos esta receta' }),
    ).toBeInTheDocument();
  });
});
