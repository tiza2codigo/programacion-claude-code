/**
 * Lista de la compra del plan de la casa (HU-06, HU-07, W3). Sumar, redondear, quitar básicos y
 * lo de la nevera, agrupar y ordenar lo hace la API (D1, D8): la pantalla respeta el orden que
 * llega, da formato a las cantidades y traduce unidades y categorías.
 */
import { Link } from 'react-router';
import { categoryName, formatQuantity, useShoppingList } from '@recetario/client';
import { LoadError, Loading, Notice } from '../components/common.tsx';
import { useI18n } from '../i18n.tsx';

export function ShoppingPage() {
  const { t, tp, language } = useI18n();
  const query = useShoppingList();

  const heading = <h1>{t('nav.shopping')}</h1>;
  if (query.isPending) {
    return (
      <>
        {heading}
        <Loading />
      </>
    );
  }
  if (query.isError) {
    return (
      <>
        {heading}
        <LoadError onRetry={() => void query.refetch()} />
      </>
    );
  }

  const { list, offline } = query.data;
  if (!list) {
    return (
      <>
        {heading}
        <p>{t('shopping.noPlan')}</p>
        <Link to="/plan">{t('shopping.goToPlan')}</Link>
      </>
    );
  }

  return (
    <>
      {heading}
      {offline && <Notice>{t('shopping.offline')}</Notice>}
      {list.removed_by_fridge > 0 && (
        <p role="status">{tp('shopping.removed', list.removed_by_fridge)}</p>
      )}
      {list.groups.length === 0 && <p>{t('shopping.empty')}</p>}
      {list.groups.map((group) => {
        const name = categoryName(language, group);
        return (
          <section key={group.category} aria-label={name}>
            <h2>{name}</h2>
            <ul>
              {group.items.map((item) => (
                <li key={item.ingredient_id}>
                  <span>{item.name}</span>{' '}
                  <span>{formatQuantity(item.quantity, item.unit, language)}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
