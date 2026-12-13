/**
 * Lista de la compra en texto plano, para compartirla desde el móvil (HU-14). Solo da formato y
 * traduce (D8, D19): respeta los grupos y el orden que calcula la API (CA-06.5), con las
 * cantidades y las categorías en el idioma de la interfaz del dispositivo. Los nombres de los
 * ingredientes van tal como llegan de `data/` (R1). No depende de React.
 */
import type { ShoppingList } from '../api/types.ts';
import { categoryName, translate, type Language } from '../i18n/index.ts';
import { formatQuantity } from './index.ts';

/**
 * «Lista de la compra», una línea en blanco y, por cada pasillo, su nombre seguido de una línea
 * «- nombre: cantidad» por ingrediente. Los pasillos se separan con una línea en blanco.
 */
export function shoppingListText(
  list: Pick<ShoppingList, 'groups'>,
  language: Language,
): string {
  const sections = list.groups
    .filter((group) => group.items.length > 0)
    .map((group) =>
      [
        categoryName(language, group),
        ...group.items.map(
          (item) => `- ${item.name}: ${formatQuantity(item.quantity, item.unit, language)}`,
        ),
      ].join('\n'),
    );
  return [translate(language, 'shopping.shareTitle'), ...sections].join('\n\n');
}
