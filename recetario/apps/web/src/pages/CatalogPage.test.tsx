import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import recipesFile from '../../../../data/recipes.json' with { type: 'json' };
import type { RecipeList } from '@recetario/client';
import { recipes } from '@recetario/client/mocks/fixtures';
import { renderApp } from '../test/render.tsx';
import { server } from '../test/server.ts';

/** Registra las peticiones al catálogo y responde con `respond(url)`. */
function recordCatalog(respond: (url: URL) => RecipeList = () => ({ recipes })) {
  const urls: URL[] = [];
  server.use(
    http.get('*/api/recipes', ({ request }) => {
      const url = new URL(request.url);
      urls.push(url);
      return HttpResponse.json(respond(url));
    }),
  );
  return urls;
}

const recipeList = () => screen.getByRole('list', { name: /Catálogo|Catalog/ });
const item = (title: string) =>
  within(recipeList()).getByRole('link', { name: title }).closest('li') as HTMLElement;

describe('CatalogPage', () => {
  it('CA-01.1: shows the 120 recipes with title, time, difficulty and tags in Spanish', async () => {
    renderApp('es', '/catalog');
    expect(await screen.findByText('120 recetas')).toBeInTheDocument();
    expect(within(recipeList()).getAllByRole('link')).toHaveLength(120);

    const first = recipesFile[0]!;
    const row = item(first.title);
    expect(row).toHaveTextContent('Crema de guisante');
    expect(row).toHaveTextContent('45 min · Media');
    expect(within(row).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Vegetariana',
      'Vegana',
      'Sin gluten',
      'Sin lactosa',
    ]);
  });

  it('CA-01.1: shows the labels in English and the titles as in data/ (R1, R2)', async () => {
    renderApp('en', '/catalog');
    expect(await screen.findByText('120 recipes')).toBeInTheDocument();
    const row = item('Crema de guisante');
    expect(row).toHaveTextContent('45 min · Medium');
    expect(within(row).getByText('Vegan')).toBeInTheDocument();
    expect(within(row).getByText('Gluten-free')).toBeInTheDocument();
  });

  it('CA-01.2: sends the search text to the API', async () => {
    const urls = recordCatalog();
    const user = userEvent.setup();
    renderApp('es', '/catalog');
    await user.type(await screen.findByRole('searchbox', { name: 'Buscar por título' }), 'arroz');
    expect(urls.at(-1)?.searchParams.get('q')).toBe('arroz');
  });

  it('CA-01.3: sends «Vegana» and «Sin gluten» together and shows what the API returns', async () => {
    const urls = recordCatalog((url) => ({
      recipes: recipes.filter((r) =>
        url.searchParams.getAll('tags').every((tag) => r.tags.includes(tag as never)),
      ),
    }));
    const user = userEvent.setup();
    renderApp('es', '/catalog');
    await screen.findByText('120 recetas');
    await user.click(screen.getByRole('checkbox', { name: 'Vegana' }));
    await user.click(screen.getByRole('checkbox', { name: 'Sin gluten' }));
    expect(urls.at(-1)?.searchParams.getAll('tags')).toEqual(['vegan', 'gluten-free']);
    for (const link of within(recipeList()).getAllByRole('link')) {
      const row = link.closest('li') as HTMLElement;
      expect(row).toHaveTextContent('Vegana');
      expect(row).toHaveTextContent('Sin gluten');
    }
  });

  it('CA-01.4: sends the maximum time of 30 minutes', async () => {
    const urls = recordCatalog();
    const user = userEvent.setup();
    renderApp('en', '/catalog');
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Maximum time' }), '30 min');
    expect(urls.at(-1)?.searchParams.get('max_minutes')).toBe('30');
  });

  it('CA-01.5: shows «No hay recetas con estos filtros» and lets me clear them', async () => {
    const urls = recordCatalog((url) => (url.search === '' ? { recipes } : { recipes: [] }));
    const user = userEvent.setup();
    renderApp('es', '/catalog?tag=dessert&tag=high-protein&max=15');
    expect(await screen.findByText('No hay recetas con estos filtros')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(await screen.findByText('120 recetas')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Postre' })).not.toBeChecked();
    expect(urls.at(-1)?.search).toBe('');
  });

  it('CA-01.5: shows the empty message and the option in English', async () => {
    recordCatalog(() => ({ recipes: [] }));
    renderApp('en', '/catalog?max=15');
    expect(await screen.findByText('No recipes match these filters')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument();
  });

  it('CA-12.1: shows the 95 recipes the API returns with the egg allergy', async () => {
    const withoutEgg = recipes.filter(
      (r) => !recipesFile.find((f) => f.id === r.id)!.ingredients.some((i) => i.ingredient_id === 'egg'),
    );
    recordCatalog(() => ({ recipes: withoutEgg }));
    renderApp('es', '/catalog');
    expect(await screen.findByText('95 recetas')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Tortilla de patata' })).not.toBeInTheDocument();
  });

  it('CA-02.2: opens a recipe from the catalog and goes back keeping the filters', async () => {
    const user = userEvent.setup();
    renderApp('es', '/catalog?q=guiso');
    await user.click(await screen.findByRole('link', { name: 'Guiso de pollo' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Guiso de pollo' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Volver al catálogo' }));
    expect(await screen.findByRole('searchbox')).toHaveValue('guiso');
  });
});
