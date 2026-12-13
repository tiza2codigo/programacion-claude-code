/**
 * Mocks MSW de cada operación del contrato. Las pantallas trabajan contra ellos sin esperar al
 * backend (TASKS.md, fase 2). Responden en cualquier origen (`*`), así valen para la web (mismo
 * origen) y para el móvil (`http://localhost:8080` en los tests, D21).
 *
 * Las respuestas calculadas (compra, recetas con lo que hay, candidatos) vienen vacías: cada test
 * fija la suya con `server.use(...)`.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import type {
  Allergies,
  Candidates,
  Day,
  DetectResponse,
  ErrorResponse,
  Health,
  IngredientList,
  Matches,
  Plan,
  PlanUpdate,
  RecipeDetail,
  RecipeList,
  ResolveResponse,
  ShoppingList,
  Slot,
  VisionHealth,
  paths,
} from '../api/types.ts';
import { examplePlan, ingredients, recipeDetail, recipes } from './fixtures.ts';

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';
export type ContractRoute = { method: Method; path: keyof paths };

/** Convierte `/api/recipes/{recipe_id}` en el patrón de MSW `*\/api/recipes/:recipe_id`. */
export function mswPath(path: keyof paths): string {
  return `*${path.replace(/\{(\w+)\}/g, ':$1')}`;
}

const notFound = (code: 'recipe_not_found' | 'plan_not_found') =>
  HttpResponse.json<ErrorResponse>({ detail: { code } }, { status: 404 });

function route<P extends keyof paths>(
  method: Method,
  path: P,
  resolver: Parameters<typeof http.get>[1],
): { route: ContractRoute; handler: HttpHandler } {
  return { route: { method, path }, handler: http[method](mswPath(path), resolver) };
}

const table = [
  route('get', '/api/recipes', () => HttpResponse.json<RecipeList>({ recipes })),
  route('get', '/api/recipes/{recipe_id}', ({ params }) => {
    const detail = recipeDetail(String(params.recipe_id));
    return detail ? HttpResponse.json<RecipeDetail>(detail) : notFound('recipe_not_found');
  }),
  route('get', '/api/ingredients', () => HttpResponse.json<IngredientList>({ ingredients })),
  route('post', '/api/ingredients/resolve', () =>
    HttpResponse.json<ResolveResponse>({ ingredients: [] }),
  ),
  route('get', '/api/plan', () => HttpResponse.json<Plan>(examplePlan)),
  route('post', '/api/plan', () => HttpResponse.json<Plan>(examplePlan)),
  route('patch', '/api/plan', async ({ request }) => {
    const body = (await request.json()) as PlanUpdate;
    return HttpResponse.json<Plan>({ ...examplePlan, servings: body.servings });
  }),
  route('post', '/api/plan/example', () => HttpResponse.json<Plan>(examplePlan)),
  route('get', '/api/plan/meals/{day}/{slot}/candidates', ({ params }) =>
    HttpResponse.json<Candidates>({
      day: params.day as Day,
      slot: params.slot as Slot,
      recipes: [],
    }),
  ),
  route('post', '/api/plan/meals/{day}/{slot}/swap', () => HttpResponse.json<Plan>(examplePlan)),
  route('get', '/api/allergies', () => HttpResponse.json<Allergies>({ ingredient_ids: [] })),
  route('put', '/api/allergies', async ({ request }) => {
    const body = (await request.json()) as Allergies;
    return HttpResponse.json<Allergies>({
      ingredient_ids: [...new Set(body.ingredient_ids)].sort(),
    });
  }),
  route('post', '/api/shopping-list', () =>
    HttpResponse.json<ShoppingList>({ groups: [], removed_by_fridge: 0 }),
  ),
  route('post', '/api/matches', () => HttpResponse.json<Matches>({ possible: [], almost: [] })),
  route('get', '/api/health', () => HttpResponse.json<Health>({ status: 'ok' })),
];

/**
 * Servicio de visión (`contracts/openapi-vision.json`). Por defecto el modelo no ve nada: cada
 * test fija los nombres que devuelve.
 */
export const visionHandlers: HttpHandler[] = [
  http.get('*/vision/health', () =>
    HttpResponse.json<VisionHealth>({ status: 'ok', model: 'qwen3-vl:2b-instruct' }),
  ),
  http.post('*/vision/detect', () => HttpResponse.json<DetectResponse>({ names: [] })),
];

export const contractRoutes: ContractRoute[] = table.map((entry) => entry.route);
export const handlers: HttpHandler[] = [
  ...table.map((entry) => entry.handler),
  ...visionHandlers,
];
