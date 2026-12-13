import { describe, expect, it } from 'vitest';
import { formatNumber, formatQuantity } from './index.ts';

describe('format', () => {
  it('CA-13.3: formats quantities with one decimal and the separator of each language', () => {
    expect(formatQuantity(523.3333333, 'g', 'es')).toBe('523,3 g');
    expect(formatQuantity(523.3333333, 'g', 'en')).toBe('523.3 g');
    expect(formatQuantity(73.333, 'g', 'es')).toBe('73,3 g');
  });

  it('CA-13.3: translates the units (R2)', () => {
    expect(formatQuantity(1, 'unit', 'es')).toBe('1 ud.');
    expect(formatQuantity(1, 'unit', 'en')).toBe('1 pc');
    expect(formatQuantity(1, 'tbsp', 'es')).toBe('1 cda.');
    expect(formatQuantity(1, 'tbsp', 'en')).toBe('1 tbsp');
    expect(formatQuantity(0.5, 'tsp', 'es')).toBe('0,5 cdta.');
    expect(formatQuantity(0.5, 'tsp', 'en')).toBe('0.5 tsp');
    expect(formatQuantity(2800, 'ml', 'es')).toBe('2800 ml');
  });

  it('R3: drops the decimals of whole numbers and keeps the exact value untouched', () => {
    const exact = 250;
    expect(formatNumber(exact, 'es')).toBe('250');
    expect(formatNumber(0.25, 'es')).toBe('0,3');
    expect(exact).toBe(250);
  });
});
