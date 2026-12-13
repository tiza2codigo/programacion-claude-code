import { describe, expect, it } from 'vitest';
import type { ShoppingGroup } from '../api/types.ts';
import { shoppingListText } from './shopping-text.ts';

// Parte de la lista del plan de ejemplo (2 raciones, nevera vacía), en el orden de la API.
const groups: ShoppingGroup[] = [
  {
    category: 'produce',
    name: 'Frutas y verduras',
    aisle_order: 1,
    items: [
      { ingredient_id: 'lemon', name: 'limón', quantity: 1, unit: 'unit' },
      { ingredient_id: 'carrot', name: 'zanahoria', quantity: 523.3333333333334, unit: 'g' },
    ],
  },
  {
    category: 'meat',
    name: 'Carnicería',
    aisle_order: 2,
    items: [{ ingredient_id: 'ham', name: 'jamón cocido', quantity: 73.33333333333333, unit: 'g' }],
  },
  {
    category: 'pantry',
    name: 'Despensa',
    aisle_order: 6,
    items: [
      { ingredient_id: 'vegetable_stock', name: 'caldo de verduras', quantity: 2800, unit: 'ml' },
      { ingredient_id: 'vinegar', name: 'vinagre', quantity: 1, unit: 'tbsp' },
    ],
  },
];

describe('shoppingListText', () => {
  it('CA-14.2: groups the items by aisle, in the order of the API, in Spanish', () => {
    expect(shoppingListText({ groups }, 'es')).toBe(
      [
        'Lista de la compra',
        '',
        'Frutas y verduras',
        '- limón: 1 ud.',
        '- zanahoria: 523,3 g',
        '',
        'Carnicería',
        '- jamón cocido: 73,3 g',
        '',
        'Despensa',
        '- caldo de verduras: 2800 ml',
        '- vinagre: 1 cda.',
      ].join('\n'),
    );
  });

  it('CA-14.3: in English translates title, aisles and units and keeps the catalogue names', () => {
    expect(shoppingListText({ groups }, 'en')).toBe(
      [
        'Shopping list',
        '',
        'Fruit and vegetables',
        '- limón: 1 pc',
        '- zanahoria: 523.3 g',
        '',
        'Butcher',
        '- jamón cocido: 73.3 g',
        '',
        'Pantry',
        '- caldo de verduras: 2,800 ml',
        '- vinagre: 1 tbsp',
      ].join('\n'),
    );
  });

  it('CA-14.2: leaves out aisles without items', () => {
    const text = shoppingListText(
      { groups: [...groups, { category: 'bakery', name: 'Panadería', aisle_order: 5, items: [] }] },
      'es',
    );
    expect(text).not.toContain('Panadería');
  });
});
