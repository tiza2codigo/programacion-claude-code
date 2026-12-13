/**
 * Lista de la compra del plan de la casa (HU-06, HU-07, M3). Sumar, redondear, quitar básicos y
 * lo de la nevera, agrupar y ordenar lo hace la API (D1, D8): la pantalla respeta el orden que
 * llega, da formato a las cantidades y traduce unidades y categorías. Sin conexión, muestra la
 * última lista guardada en el dispositivo (CA-06.8). «Compartir» abre el menú de compartir del
 * sistema con la lista en texto (HU-14); el texto lo arma `shoppingListText()` del cliente.
 */
import { useRouter } from 'expo-router';
import { Share, Text, View } from 'react-native';
import {
  categoryName,
  formatQuantity,
  shoppingListText,
  useShoppingList,
} from '@recetario/client';
import { useRefreshOnFocus } from '../components/hooks.ts';
import {
  Body,
  Button,
  Card,
  Heading,
  LoadError,
  Loading,
  Notice,
  Screen,
  styles,
} from '../components/ui.tsx';
import { useI18n } from '../i18n.tsx';

export function ShoppingScreen() {
  const { t, tp, language } = useI18n();
  const router = useRouter();
  const query = useShoppingList();
  useRefreshOnFocus(query.refetch);

  const heading = <Heading>{t('nav.shopping')}</Heading>;
  if (query.isPending) {
    return (
      <Screen>
        {heading}
        <Loading />
      </Screen>
    );
  }
  if (query.isError) {
    return (
      <Screen>
        {heading}
        <LoadError onRetry={() => void query.refetch()} />
      </Screen>
    );
  }

  const { list, offline } = query.data;
  if (!list) {
    return (
      <Screen>
        {heading}
        <Body>{t('shopping.noPlan')}</Body>
        <Button variant="link" label={t('shopping.goToPlan')} onPress={() => router.push('/plan')} />
      </Screen>
    );
  }

  return (
    <Screen>
      {heading}
      {offline && <Notice>{t('shopping.offline')}</Notice>}
      {list.removed_by_fridge > 0 && <Notice>{tp('shopping.removed', list.removed_by_fridge)}</Notice>}
      {list.groups.length === 0 ? (
        <Body>{t('shopping.empty')}</Body>
      ) : (
        // Compartir es local: funciona también con la última lista guardada (CA-14.4).
        <Button
          variant="secondary"
          label={t('shopping.share')}
          onPress={() =>
            // Cerrar el menú sin compartir no es un error; si el sistema falla, no hay nada que hacer.
            void Share.share({
              title: t('shopping.shareTitle'),
              message: shoppingListText(list, language),
            }).catch(() => undefined)
          }
        />
      )}
      {list.groups.map((group) => {
        const name = categoryName(language, group);
        return (
          <Card key={group.category}>
            <View accessibilityLabel={name} style={styles.section}>
              <Heading level={2}>{name}</Heading>
              {group.items.map((item) => {
                const quantity = formatQuantity(item.quantity, item.unit, language);
                return (
                  <View
                    key={item.ingredient_id}
                    accessible
                    accessibilityLabel={`${item.name}, ${quantity}`}
                    style={[styles.row, { justifyContent: 'space-between' }]}
                  >
                    <Text style={styles.body}>{item.name}</Text>
                    <Text style={[styles.body, { fontWeight: '600' }]}>{quantity}</Text>
                  </View>
                );
              })}
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}
