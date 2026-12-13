/**
 * Textos de la interfaz en español y en inglés (R2, D19). Ningún componente escribe un texto
 * literal: todos salen de aquí. El contenido del catálogo no pasa por i18n (R1).
 */
import type { Day, Difficulty, ShoppingGroup, Slot, Tag, Unit } from '../api/types.ts';
import en from './en.json' with { type: 'json' };
import es from './es.json' with { type: 'json' };

export const LANGUAGES = ['es', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

export type MessageKey = keyof typeof es;
export type Messages = Record<MessageKey, string>;
export type MessageParams = Readonly<Record<string, string | number>>;

/** Claves con variantes `.one` y `.other` para los plurales. */
export type PluralKey = {
  [K in MessageKey]: K extends `${infer Base}.other`
    ? `${Base}.one` extends MessageKey
      ? Base
      : never
    : never;
}[MessageKey];

// `satisfies` obliga a que en.json tenga las mismas claves que es.json.
export const messages = { es, en: en satisfies Messages } as const satisfies Record<
  Language,
  Messages
>;

/** Texto de `key`, con los `{nombre}` sustituidos por `params`. */
export function translate(language: Language, key: MessageKey, params?: MessageParams): string {
  const text: string = messages[language][key];
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

/** Texto en singular o plural según `count` (que llega como `{count}`). */
export function translatePlural(
  language: Language,
  key: PluralKey,
  count: number,
  params?: MessageParams,
): string {
  const rule = new Intl.PluralRules(locale(language)).select(count) === 'one' ? 'one' : 'other';
  return translate(language, `${key}.${rule}` as MessageKey, { count, ...params });
}

/** Locale de `Intl` para el idioma de la interfaz (D8). */
export function locale(language: Language): string {
  return language === 'es' ? 'es-ES' : 'en';
}

// Traducción de los códigos que devuelve la API (D8, R2).
export const tagLabel = (language: Language, tag: Tag) => translate(language, `tag.${tag}`);
export const unitLabel = (language: Language, unit: Unit) => translate(language, `unit.${unit}`);
export const dayLabel = (language: Language, day: Day) => translate(language, `day.${day}`);
export const slotLabel = (language: Language, slot: Slot) => translate(language, `slot.${slot}`);
export const difficultyLabel = (language: Language, difficulty: Difficulty) =>
  translate(language, `difficulty.${difficulty}`);

/**
 * Nombre de una categoría de la compra. En español es el `name` de `data/` que devuelve la API;
 * en inglés, su traducción (R2).
 */
export function categoryName(
  language: Language,
  group: Pick<ShoppingGroup, 'category' | 'name'>,
): string {
  return language === 'es' ? group.name : translate(language, `category.${group.category}`);
}
