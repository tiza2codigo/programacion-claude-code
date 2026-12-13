/**
 * Formato de pantalla de las cantidades (R3, D8): como máximo un decimal y el separador del
 * idioma. La API devuelve el valor exacto; aquí solo se da formato, no se redondea para calcular.
 */
import type { Unit } from '../api/types.ts';
import { locale, unitLabel, type Language } from '../i18n/index.ts';

const formatters = new Map<Language, Intl.NumberFormat>();

export function formatNumber(value: number, language: Language): string {
  let formatter = formatters.get(language);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale(language), { maximumFractionDigits: 1 });
    formatters.set(language, formatter);
  }
  return formatter.format(value);
}

/** «huevo y leche» en español, «huevo and leche» en inglés (los nombres son los del catálogo). */
export function formatList(items: readonly string[], language: Language): string {
  return new Intl.ListFormat(locale(language), { type: 'conjunction' }).format(items);
}

/** «523,3 g» en español, «523.3 g» en inglés; «1 ud.» / «1 pc». */
export function formatQuantity(quantity: number, unit: Unit, language: Language): string {
  return `${formatNumber(quantity, language)} ${unitLabel(language, unit)}`;
}
