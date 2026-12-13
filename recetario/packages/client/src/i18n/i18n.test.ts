import { describe, expect, it } from 'vitest';
import ingredientsFile from '../../../../data/ingredients.json' with { type: 'json' };
import { DAYS, TAGS } from '../api/codes.ts';
import {
  LANGUAGES,
  categoryName,
  dayLabel,
  difficultyLabel,
  messages,
  tagLabel,
  translate,
  translatePlural,
  unitLabel,
} from './index.ts';

describe('i18n', () => {
  it('CA-13.5: every text exists in both languages and none is empty', () => {
    const esKeys = Object.keys(messages.es).sort();
    const enKeys = Object.keys(messages.en).sort();
    expect(enKeys).toEqual(esKeys);
    for (const language of LANGUAGES) {
      for (const [key, text] of Object.entries(messages[language])) {
        expect(text.trim(), `${language}:${key}`).not.toBe('');
      }
    }
  });

  it('R2: navigation texts exist in Spanish and English', () => {
    const keys = ['nav.catalog', 'nav.plan', 'nav.shopping', 'nav.fridge', 'nav.settings'] as const;
    expect(keys.map((k) => translate('es', k))).toEqual([
      'Catálogo',
      'Plan',
      'Compra',
      'Nevera',
      'Ajustes',
    ]);
    expect(keys.map((k) => translate('en', k))).toEqual([
      'Catalog',
      'Plan',
      'Shopping',
      'Fridge',
      'Settings',
    ]);
  });

  it('R2: translates tags, units, days and difficulty as in the table of R2', () => {
    expect(TAGS.map((tag) => tagLabel('es', tag))).toEqual([
      'Vegetariana',
      'Vegana',
      'Sin gluten',
      'Sin lactosa',
      'Rápida',
      'Rica en proteína',
      'Desayuno',
      'Postre',
    ]);
    expect(TAGS.map((tag) => tagLabel('en', tag))).toEqual([
      'Vegetarian',
      'Vegan',
      'Gluten-free',
      'Lactose-free',
      'Quick',
      'High protein',
      'Breakfast',
      'Dessert',
    ]);
    const units = ['g', 'ml', 'tbsp', 'tsp', 'unit'] as const;
    expect(units.map((u) => unitLabel('es', u))).toEqual(['g', 'ml', 'cda.', 'cdta.', 'ud.']);
    expect(units.map((u) => unitLabel('en', u))).toEqual(['g', 'ml', 'tbsp', 'tsp', 'pc']);
    expect(DAYS.map((d) => dayLabel('es', d))).toEqual([
      'lunes',
      'martes',
      'miércoles',
      'jueves',
      'viernes',
      'sábado',
      'domingo',
    ]);
    expect(dayLabel('en', 'monday')).toBe('Monday');
    expect(difficultyLabel('es', 'medium')).toBe('Media');
    expect(difficultyLabel('en', 'hard')).toBe('Hard');
  });

  it('R2: shopping categories use the name of data/ in Spanish and a translation in English', () => {
    for (const category of ingredientsFile.categories) {
      const group = { category: category.id as 'produce', name: category.name };
      expect(categoryName('es', group)).toBe(category.name);
      expect(translate('es', `category.${group.category}`)).toBe(category.name);
    }
    expect(categoryName('en', { category: 'produce', name: 'Frutas y verduras' })).toBe(
      'Fruit and vegetables',
    );
    expect(categoryName('en', { category: 'dairy', name: 'Lácteos y huevos' })).toBe(
      'Dairy and eggs',
    );
  });

  it('CA-03.5: fills the parameters of a message', () => {
    expect(translate('es', 'plan.notEnough', { available: 6, needed: 14 })).toBe(
      'Solo 6 recetas cumplen estas preferencias y hacen falta 14. Prueba a relajar las preferencias.',
    );
    expect(translate('en', 'plan.notEnough', { available: 6, needed: 14 })).toContain(
      'Only 6 recipes',
    );
  });

  it('CA-07.3: uses singular or plural for the removed counter', () => {
    expect(translatePlural('es', 'shopping.removed', 1)).toBe(
      '1 ingrediente quitado por estar en la nevera',
    );
    expect(translatePlural('es', 'shopping.removed', 2)).toBe(
      '2 ingredientes quitados por estar en la nevera',
    );
    expect(translatePlural('en', 'shopping.removed', 1)).toBe(
      '1 ingredient removed because it is in the fridge',
    );
  });
});
