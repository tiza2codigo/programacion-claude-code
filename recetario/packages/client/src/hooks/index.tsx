/**
 * Hooks de datos compartidos por la web y el móvil (D2), sobre TanStack Query. Los componentes de
 * pantalla no se comparten, pero sí cómo piden y guardan los datos.
 */
import {
  QueryClient,
  QueryClientProvider,
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { ApiClient, DetectImage, RecipeFilters, RecipeOptions } from '../api/client.ts';
import type { Day, Ingredient, Plan, PlanCreate, Slot, SwapRequest } from '../api/types.ts';
import { fetchPlan, fetchShoppingList, type PlanResult } from '../offline/index.ts';
import type { FridgeStore } from '../session/fridge.ts';
import type { DeviceStore } from '../storage/device.ts';

type Recetario = { api: ApiClient; device: DeviceStore; fridge: FridgeStore };

const RecetarioContext = createContext<Recetario | null>(null);

export const queryKeys = {
  recipes: (filters: RecipeFilters) => ['recipes', filters] as const,
  recipe: (id: string, options: RecipeOptions) => ['recipe', id, options] as const,
  plan: ['plan'] as const,
  candidates: (day: Day, slot: Slot) => ['plan', 'candidates', day, slot] as const,
  shoppingList: (fridge: readonly string[]) => ['shopping-list', fridge] as const,
  matches: (fridge: readonly string[]) => ['matches', fridge] as const,
  ingredientSearch: (q: string) => ['ingredients', q] as const,
  allIngredients: ['ingredients', 'all'] as const,
  allergies: ['allergies'] as const,
};

/** QueryClient con lo que esperan las pantallas: sin reintentos que retrasen el aviso offline. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: true, staleTime: 0 },
      mutations: { retry: false },
    },
  });
}

export function RecetarioProvider({
  api,
  device,
  fridge,
  queryClient,
  children,
}: Recetario & { queryClient: QueryClient; children: ReactNode }) {
  return (
    <RecetarioContext value={{ api, device, fridge }}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </RecetarioContext>
  );
}

export function useRecetario(): Recetario {
  const context = useContext(RecetarioContext);
  if (!context) throw new Error('Los hooks de @recetario/client necesitan un <RecetarioProvider>.');
  return context;
}

/** Nevera confirmada de la sesión (R5). */
export function useFridge(): readonly string[] {
  const { fridge } = useRecetario();
  return useSyncExternalStore(fridge.subscribe, fridge.get, fridge.get);
}

export function useRecipes(filters: RecipeFilters) {
  const { api } = useRecetario();
  return useQuery({
    queryKey: queryKeys.recipes(filters),
    queryFn: ({ signal }) => api.listRecipes(filters, signal),
    placeholderData: keepPreviousData,
  });
}

export function useRecipe(id: string, options: RecipeOptions, { enabled = true } = {}) {
  const { api } = useRecetario();
  return useQuery({
    queryKey: queryKeys.recipe(id, options),
    queryFn: ({ signal }) => api.getRecipe(id, options, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/**
 * Plan de la casa (CA-05.1). Se vuelve a pedir al abrir la pantalla y al volver a la app
 * (CA-05.4); sin conexión, devuelve la última copia del dispositivo (CA-05.3).
 */
export function usePlan() {
  const { api, device } = useRecetario();
  return useQuery({
    queryKey: queryKeys.plan,
    queryFn: ({ signal }) => fetchPlan(api, device, signal),
  });
}

export function useCandidates(day: Day, slot: Slot, { enabled = true } = {}) {
  const { api } = useRecetario();
  return useQuery({
    queryKey: queryKeys.candidates(day, slot),
    queryFn: ({ signal }) => api.getCandidates(day, slot, signal),
    enabled,
  });
}

/** Lista de la compra del plan con la nevera de la sesión (HU-06, HU-07). */
export function useShoppingList() {
  const { api, device } = useRecetario();
  const fridge = useFridge();
  return useQuery({
    queryKey: queryKeys.shoppingList(fridge),
    queryFn: ({ signal }) => fetchShoppingList(api, device, fridge, signal),
  });
}

/** Guarda el plan nuevo y marca la compra para recalcular (CA-06.6, CA-06.7). */
function usePlanMutation<V>(mutate: (api: ApiClient, variables: V) => Promise<Plan>) {
  const { api, device } = useRecetario();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables: V) => mutate(api, variables),
    onSuccess: async (plan) => {
      queryClient.setQueryData<PlanResult>(queryKeys.plan, { plan, offline: false });
      await device.saveLastPlan(plan);
      await queryClient.invalidateQueries({ queryKey: ['shopping-list'] });
      queryClient.removeQueries({ queryKey: ['plan', 'candidates'] });
    },
  });
}

export const useCreatePlan = () =>
  usePlanMutation((api, body: PlanCreate) => api.createPlan(body));

export const useLoadExamplePlan = () => usePlanMutation((api, _: void) => api.loadExamplePlan());

export const useUpdatePlanServings = () =>
  usePlanMutation((api, servings: number) => api.updatePlanServings(servings));

export const useSwapMeal = () =>
  usePlanMutation((api, { day, slot, ...body }: { day: Day; slot: Slot } & SwapRequest) =>
    api.swapMeal(day, slot, body),
  );

/**
 * Foto → ingredientes del catálogo (HU-09): `vision` devuelve nombres en bruto y la API los
 * convierte en ingredientes del catálogo, sin básicos ni repetidos (D10, CA-09.2–09.4).
 * La foto solo viaja en la petición (CA-09.5).
 */
export function useDetectIngredients() {
  const { api } = useRecetario();
  return useMutation({
    mutationFn: async (image: DetectImage): Promise<Ingredient[]> => {
      const { names } = await api.detectIngredients(image);
      if (names.length === 0) return [];
      const { ingredients } = await api.resolveIngredients(names);
      return ingredients;
    },
  });
}

/**
 * Recetas posibles y «Te falta poco» con una lista de ingredientes (HU-11). La lista viaja en la
 * petición y no se guarda (R5). Con la lista vacía no se pide nada.
 */
export function useMatches(fridge: readonly string[]) {
  const { api } = useRecetario();
  return useQuery({
    queryKey: queryKeys.matches(fridge),
    queryFn: ({ signal }) => api.findMatches({ fridge: [...fridge] }, signal),
    enabled: fridge.length > 0,
  });
}

/** Los ingredientes del catálogo, en el orden de la API (para poner nombre a las alergias). */
export function useIngredients() {
  const { api } = useRecetario();
  return useQuery({
    queryKey: queryKeys.allIngredients,
    queryFn: ({ signal }) => api.searchIngredients('', signal),
    staleTime: Infinity,
  });
}

/** Alergias de la casa, compartidas por todos los dispositivos (CA-12.5). */
export function useAllergies() {
  const { api } = useRecetario();
  return useQuery({
    queryKey: queryKeys.allergies,
    queryFn: ({ signal }) => api.getAllergies(signal),
  });
}

/**
 * Guarda la lista entera de alergias (gana el último cambio). Como la API las aplica en todo
 * (catálogo, plan, compra, recetas con lo que hay), después se vuelve a pedir todo (HU-12).
 */
export function useSaveAllergies() {
  const { api } = useRecetario();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ingredientIds: readonly string[]) => api.putAllergies(ingredientIds),
    onSuccess: async (allergies) => {
      queryClient.setQueryData(queryKeys.allergies, allergies);
      await queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== 'allergies' && query.queryKey[0] !== 'ingredients',
      });
    },
  });
}

/**
 * Buscador para añadir ingredientes a la nevera (CA-10.2): propone solo ingredientes del catálogo,
 * en el orden de la API. Sin texto no se pide nada.
 */
export function useIngredientSearch(q: string) {
  const { api } = useRecetario();
  const text = q.trim();
  return useQuery({
    queryKey: queryKeys.ingredientSearch(text),
    queryFn: ({ signal }) => api.searchIngredients(text, signal),
    enabled: text.length > 0,
    placeholderData: keepPreviousData,
  });
}
