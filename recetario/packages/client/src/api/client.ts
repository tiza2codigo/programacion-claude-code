/**
 * Cliente HTTP de la API del servidor de casa, con los tipos del contrato. Solo hace peticiones:
 * no filtra, no escala ni calcula nada (D1). La web usa su propio origen (D14); el móvil, la
 * dirección configurada.
 */
import type {
  Allergies,
  Candidates,
  Day,
  DetectResponse,
  ErrorCode,
  Health,
  IngredientList,
  Matches,
  MatchesRequest,
  NotEnoughRecipesResponse,
  Plan,
  PlanCreate,
  RecipeDetail,
  RecipeList,
  ResolveResponse,
  ShoppingList,
  Slot,
  SwapRequest,
  Tag,
  VisionHealth,
} from './types.ts';

/** El servidor ha respondido con un error. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`HTTP ${status}`);
    this.name = 'ApiError';
  }

  /** `detail.code` del cuerpo del error, si lo hay. */
  get code(): ErrorCode | 'not_enough_recipes' | undefined {
    const detail = (this.body as { detail?: { code?: unknown } } | null)?.detail;
    return typeof detail?.code === 'string' ? (detail.code as ErrorCode) : undefined;
  }
}

/** No se ha llegado al servidor de casa (sin conexión, servidor apagado, dirección mala). */
export class NetworkError extends Error {
  constructor(override readonly cause: unknown) {
    super('No se llega al servidor de casa');
    this.name = 'NetworkError';
  }
}

export function isNetworkError(error: unknown): error is NetworkError {
  return error instanceof NetworkError;
}

export function isApiError(error: unknown, status?: number): error is ApiError {
  return error instanceof ApiError && (status === undefined || error.status === status);
}

/** Detalle del 422 de `POST /api/plan` (CA-03.5), si es ese error. */
export function notEnoughRecipes(error: unknown): NotEnoughRecipesResponse['detail'] | undefined {
  if (!isApiError(error, 422) || error.code !== 'not_enough_recipes') return undefined;
  return (error.body as NotEnoughRecipesResponse).detail;
}

export type RecipeFilters = {
  q?: string;
  tags?: readonly Tag[];
  maxMinutes?: number | null;
};

export type RecipeOptions = {
  servings?: number | null;
  fridge?: readonly string[];
};

/**
 * Foto para `/vision/detect`: un `Blob` en la web; en React Native, la referencia al fichero
 * temporal (`{uri, name, type}`), que es lo que admite su `FormData` para subir un fichero.
 */
export type DetectImage = Blob | { uri: string; name: string; type: string };

/** Lo que espera el cliente a `/vision/detect`; `vision` espera a Ollama 50 s (D13). */
export const DETECT_TIMEOUT_MS = 60_000;

type Query = Record<string, string | number | null | undefined | readonly (string | number)[]>;

export type ApiClientOptions = {
  /** Origen del servidor de casa, por ejemplo `http://localhost:8080`. */
  baseUrl: string;
  fetch?: typeof fetch;
};

export function createApiClient({ baseUrl, fetch: customFetch }: ApiClientOptions) {
  const base = baseUrl.replace(/\/+$/, '');

  async function request<T>(
    method: string,
    path: string,
    {
      query,
      body,
      form,
      signal,
    }: { query?: Query; body?: unknown; form?: FormData; signal?: AbortSignal } = {},
  ): Promise<T> {
    const url = new URL(`${base}${path}`);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value === undefined || value === null || value === '') continue;
      const values: readonly (string | number)[] = Array.isArray(value) ? value : [value];
      for (const v of values) url.searchParams.append(key, String(v));
    }
    let response: Response;
    try {
      // `globalThis.fetch` se busca en cada petición: así valen los mocks de MSW y los polyfills.
      const fetchFn = customFetch ?? globalThis.fetch;
      response = await fetchFn(url, {
        method,
        headers: body === undefined ? {} : { 'content-type': 'application/json' },
        // Con `FormData`, el navegador pone el `content-type` multipart con su separador.
        body: form ?? (body === undefined ? null : JSON.stringify(body)),
        signal: signal ?? null,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new NetworkError(error);
    }
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new ApiError(response.status, data);
    return data as T;
  }

  const mealPath = (day: Day, slot: Slot) => `/api/plan/meals/${day}/${slot}`;

  return {
    listRecipes: (filters: RecipeFilters = {}, signal?: AbortSignal) =>
      request<RecipeList>('GET', '/api/recipes', {
        query: { q: filters.q?.trim(), tags: filters.tags, max_minutes: filters.maxMinutes },
        ...(signal && { signal }),
      }),
    getRecipe: (id: string, options: RecipeOptions = {}, signal?: AbortSignal) =>
      request<RecipeDetail>('GET', `/api/recipes/${encodeURIComponent(id)}`, {
        query: { servings: options.servings, fridge: options.fridge },
        ...(signal && { signal }),
      }),
    /** Estado de la API (CA-08.2). */
    getHealth: (signal?: AbortSignal) =>
      request<Health>('GET', '/api/health', { ...(signal && { signal }) }),
    /** Estado del servicio de visión y de su modelo (CA-08.2). */
    getVisionHealth: (signal?: AbortSignal) =>
      request<VisionHealth>('GET', '/vision/health', { ...(signal && { signal }) }),
    getPlan: (signal?: AbortSignal) =>
      request<Plan>('GET', '/api/plan', { ...(signal && { signal }) }),
    createPlan: (body: PlanCreate) => request<Plan>('POST', '/api/plan', { body }),
    updatePlanServings: (servings: number) =>
      request<Plan>('PATCH', '/api/plan', { body: { servings } }),
    loadExamplePlan: () => request<Plan>('POST', '/api/plan/example'),
    getCandidates: (day: Day, slot: Slot, signal?: AbortSignal) =>
      request<Candidates>('GET', `${mealPath(day, slot)}/candidates`, {
        ...(signal && { signal }),
      }),
    swapMeal: (day: Day, slot: Slot, body: SwapRequest = {}) =>
      request<Plan>('POST', `${mealPath(day, slot)}/swap`, { body }),
    getAllergies: (signal?: AbortSignal) =>
      request<Allergies>('GET', '/api/allergies', { ...(signal && { signal }) }),
    putAllergies: (ingredientIds: readonly string[]) =>
      request<Allergies>('PUT', '/api/allergies', { body: { ingredient_ids: ingredientIds } }),
    buildShoppingList: (fridge: readonly string[], signal?: AbortSignal) =>
      request<ShoppingList>('POST', '/api/shopping-list', {
        body: { fridge },
        ...(signal && { signal }),
      }),
    /** Ingredientes del catálogo cuyo nombre contiene `q`; la API busca y ordena (CA-10.2). */
    searchIngredients: (q: string, signal?: AbortSignal) =>
      request<IngredientList>('GET', '/api/ingredients', {
        query: { q: q.trim() },
        ...(signal && { signal }),
      }),
    resolveIngredients: (names: readonly string[], signal?: AbortSignal) =>
      request<ResolveResponse>('POST', '/api/ingredients/resolve', {
        body: { names },
        ...(signal && { signal }),
      }),
    findMatches: (body: MatchesRequest, signal?: AbortSignal) =>
      request<Matches>('POST', '/api/matches', { body, ...(signal && { signal }) }),
    /**
     * Envía la foto al servicio de visión del servidor de casa (CA-09.1). Solo viaja en la
     * petición: el cliente no la guarda (CA-09.5). Pasados `DETECT_TIMEOUT_MS`, se corta (D13).
     */
    detectIngredients: (image: DetectImage, signal?: AbortSignal) => {
      const form = new FormData();
      // Los tipos son los del navegador; el `FormData` de React Native acepta `{uri, name, type}`.
      form.append('image', image as Blob);
      const timeout = AbortSignal.timeout(DETECT_TIMEOUT_MS);
      return request<DetectResponse>('POST', '/vision/detect', {
        form,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
