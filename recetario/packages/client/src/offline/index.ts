/**
 * Caché sin conexión (CA-05.3, CA-06.8, D17). Cada respuesta buena se guarda en el dispositivo;
 * si no se llega al servidor de casa, se devuelve la última copia marcada como `offline`.
 * Un error del servidor (4xx, 5xx) no es «sin conexión» y se propaga tal cual.
 */
import { isApiError, isNetworkError, type ApiClient } from '../api/client.ts';
import type { Plan, ShoppingList } from '../api/types.ts';
import type { DeviceStore } from '../storage/device.ts';

export type PlanResult = { plan: Plan | null; offline: boolean };
export type ShoppingListResult = { list: ShoppingList | null; offline: boolean };

/** `GET /api/plan`; `plan: null` si la casa no tiene plan (404). */
export async function fetchPlan(
  api: ApiClient,
  device: DeviceStore,
  signal?: AbortSignal,
): Promise<PlanResult> {
  try {
    const plan = await api.getPlan(signal);
    await device.saveLastPlan(plan);
    return { plan, offline: false };
  } catch (error) {
    if (isApiError(error, 404)) return { plan: null, offline: false };
    if (isNetworkError(error)) {
      const plan = await device.loadLastPlan();
      if (plan) return { plan, offline: true };
    }
    throw error;
  }
}

/** `POST /api/shopping-list`; `list: null` si la casa no tiene plan (404). */
export async function fetchShoppingList(
  api: ApiClient,
  device: DeviceStore,
  fridge: readonly string[],
  signal?: AbortSignal,
): Promise<ShoppingListResult> {
  try {
    const list = await api.buildShoppingList(fridge, signal);
    await device.saveLastShoppingList(list);
    return { list, offline: false };
  } catch (error) {
    if (isApiError(error, 404)) return { list: null, offline: false };
    if (isNetworkError(error)) {
      const list = await device.loadLastShoppingList();
      if (list) return { list, offline: true };
    }
    throw error;
  }
}
