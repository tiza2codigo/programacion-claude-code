/**
 * Listas de los códigos del contrato, en el orden en que se muestran. No son reglas de negocio:
 * solo enumeran los valores que admite `contracts/openapi-api.json`.
 */
import type { Day, PlanTag, Slot, Tag } from './types.ts';

export const TAGS: readonly Tag[] = [
  'vegetarian',
  'vegan',
  'gluten-free',
  'lactose-free',
  'quick',
  'high-protein',
  'breakfast',
  'dessert',
];

export const PLAN_TAGS: readonly PlanTag[] = [
  'vegetarian',
  'vegan',
  'gluten-free',
  'lactose-free',
  'quick',
  'high-protein',
];

export const DAYS: readonly Day[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

export const SLOTS: readonly Slot[] = ['lunch', 'dinner'];
