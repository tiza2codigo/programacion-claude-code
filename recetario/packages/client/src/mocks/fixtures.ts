/**
 * Datos de los mocks, sacados tal cual de `data/` (D21). Solo para tests y desarrollo de pantallas:
 * no contienen lógica de negocio (filtros, escalado, compra), que vive en la API (D1). Cada test
 * que necesite una respuesta calculada la fija con `server.use(...)`.
 */
import ingredientsFile from '../../../../data/ingredients.json' with { type: 'json' };
import mealPlan from '../../../../data/meal_plan.json' with { type: 'json' };
import recipesFile from '../../../../data/recipes.json' with { type: 'json' };
import type {
  CategoryId,
  Day,
  Difficulty,
  Ingredient,
  Plan,
  PlanMeal,
  RecipeDetail,
  RecipeSummary,
  Tag,
  Unit,
} from '../api/types.ts';

// Los básicos de los mocks son un dato fijo, no una regla calculada en el cliente.
const BASIC_IDS: ReadonlySet<string> = new Set([
  'salt',
  'olive_oil',
  'pepper_black',
  'paprika',
  'cumin',
  'oregano',
  'cinnamon',
]);

export const ingredients: Ingredient[] = ingredientsFile.ingredients.map((i) => ({
  id: i.id,
  name: i.name,
  category: i.category as CategoryId,
  unit: i.unit as Unit,
  is_basic: BASIC_IDS.has(i.id),
}));

const ingredientById = new Map(ingredients.map((i) => [i.id, i]));

function summary(r: (typeof recipesFile)[number]): RecipeSummary {
  return {
    id: r.id,
    title: r.title,
    servings: r.servings,
    time_minutes: r.time_minutes,
    difficulty: r.difficulty as Difficulty,
    tags: r.tags as Tag[],
  };
}

export const recipes: RecipeSummary[] = recipesFile.map(summary);

/** Receta con las cantidades de `data/`, sin escalar. */
export function recipeDetail(id: string): RecipeDetail | undefined {
  const r = recipesFile.find((recipe) => recipe.id === id);
  if (!r) return undefined;
  return {
    ...summary(r),
    recipe_servings: r.servings,
    steps: r.steps,
    ingredients: r.ingredients.map((ri) => {
      const ingredient = ingredientById.get(ri.ingredient_id);
      if (!ingredient) throw new Error(`Ingrediente desconocido: ${ri.ingredient_id}`);
      return {
        ingredient_id: ri.ingredient_id,
        name: ingredient.name,
        category: ingredient.category,
        quantity: ri.quantity,
        unit: ri.unit as Unit,
        is_basic: ingredient.is_basic,
        missing: null,
      };
    }),
  };
}

function meal(recipeId: string): PlanMeal {
  const r = recipes.find((recipe) => recipe.id === recipeId);
  if (!r) throw new Error(`Receta desconocida: ${recipeId}`);
  return { recipe_id: r.id, title: r.title, time_minutes: r.time_minutes, tags: r.tags };
}

/** El plan de ejemplo de `data/meal_plan.json` como plan de la casa. */
export const examplePlan: Plan = {
  week_start: mealPlan.week_start,
  servings: mealPlan.servings,
  prefs: { tags: [], max_minutes: null },
  seed: null,
  updated_at: '2026-01-05T09:00:00Z',
  days: mealPlan.days.map((d) => ({
    day: d.day as Day,
    lunch: meal(d.lunch),
    dinner: meal(d.dinner),
  })),
};
