/**
 * Respuestas calculadas que fijan los tests (D21). Son los valores de la especificación para el
 * plan de ejemplo de `data/meal_plan.json` (2 raciones, nevera vacía), escritos a mano: el móvil no
 * calcula nada (D1). Son los mismos que usan los tests de la web.
 */
import type { Matches, ResolveResponse, ShoppingGroup, ShoppingList } from '@recetario/client';
import { ingredients, recipes } from '@recetario/client/mocks/fixtures';

const g = (ingredient_id: string, name: string, quantity: number, unit: 'g' | 'ml' | 'tbsp' | 'unit') =>
  ({ ingredient_id, name, quantity, unit }) as const;

const groups: ShoppingGroup[] = [
  {
    category: 'produce',
    name: 'Frutas y verduras',
    aisle_order: 1,
    items: [
      g('garlic', 'ajo', 3, 'unit'),
      g('eggplant', 'berenjena', 400, 'g'),
      g('broccoli', 'brócoli', 200, 'g'),
      g('onion', 'cebolla', 450, 'g'),
      g('mushroom', 'champiñón', 300, 'g'),
      g('spinach', 'espinaca', 150, 'g'),
      g('lettuce', 'lechuga', 200, 'g'),
      g('lemon', 'limón', 1, 'unit'),
      g('apple', 'manzana', 2, 'unit'),
      g('potato', 'patata', 1350, 'g'),
      g('tomato', 'tomate', 400, 'g'),
      g('carrot', 'zanahoria', 523.3333333333334, 'g'),
    ],
  },
  {
    category: 'meat',
    name: 'Carnicería',
    aisle_order: 2,
    items: [
      g('ham', 'jamón cocido', 73.33333333333333, 'g'),
      g('chicken', 'pollo', 250, 'g'),
      g('beef', 'ternera', 250, 'g'),
    ],
  },
  { category: 'fish', name: 'Pescadería', aisle_order: 3, items: [g('cod', 'bacalao', 250, 'g')] },
  { category: 'dairy', name: 'Lácteos y huevos', aisle_order: 4, items: [g('egg', 'huevo', 2, 'unit')] },
  {
    category: 'pantry',
    name: 'Despensa',
    aisle_order: 6,
    items: [
      g('rice', 'arroz', 150, 'g'),
      g('vegetable_stock', 'caldo de verduras', 2800, 'ml'),
      g('pasta', 'pasta', 320, 'g'),
      g('tomato_sauce', 'tomate frito', 100, 'g'),
      g('vinegar', 'vinagre', 1, 'tbsp'),
    ],
  },
];

export const exampleShoppingList: ShoppingList = { groups, removed_by_fridge: 0 };

/** La misma lista con huevo y tomate en la nevera (CA-07.1, CA-07.3). */
export const shoppingListWithFridge: ShoppingList = {
  groups: groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !['egg', 'tomato'].includes(item.ingredient_id)),
    }))
    .filter((group) => group.items.length > 0),
  removed_by_fridge: 2,
};

function byId<T extends { id: string }>(list: readonly T[], id: string): T {
  const found = list.find((entry) => entry.id === id);
  if (!found) throw new Error(`${id} no está en data/`);
  return found;
}

const missing = (...pairs: [string, string][]) =>
  pairs.map(([ingredient_id, name]) => ({ ingredient_id, name }));

/** Nombres que «ve» el modelo en la foto de prueba, con un básico y un repetido. */
export const detectedNames = [
  'Lechuga',
  'tomates',
  'naranja',
  'vinagre',
  'aceite de oliva',
  'lechuga',
];

/** Lo que devuelve la API para esos nombres: sin el básico ni el repetido (CA-09.2–09.4). */
export const resolvedIngredients: ResolveResponse = {
  ingredients: ['lettuce', 'tomato', 'orange', 'vinegar'].map((id) => byId(ingredients, id)),
};

/** Parte de lo que devuelve la API para {lechuga, tomate, naranja, vinagre} (CA-11.2–11.4). */
export const fridgeMatches: Matches = {
  possible: [{ recipe: byId(recipes, 'r004'), missing: [] }],
  almost: [
    { recipe: byId(recipes, 'r048'), missing: missing(['bread', 'pan']) },
    { recipe: byId(recipes, 'r016'), missing: missing(['chickpea', 'garbanzo']) },
    {
      recipe: byId(recipes, 'r050'),
      missing: missing(['egg', 'huevo'], ['zucchini', 'calabacín']),
    },
  ],
};
