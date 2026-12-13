/**
 * Primera vez en el móvil (CA-08.1): sin dirección del servidor de casa, la app la pide antes de
 * nada. Lo único que se puede hacer sin ella es consultar el último plan y la última lista de la
 * compra que se guardaron en este dispositivo (CA-05.3, CA-06.8).
 */
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useAppSettings } from '../app-state.tsx';
import { Body, Button, Heading, Screen, styles } from '../components/ui.tsx';
import { useI18n } from '../i18n.tsx';
import { ServerForm } from './SettingsScreen.tsx';

export function SetupScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const { device } = useAppSettings();
  const [saved, setSaved] = useState({ plan: false, shopping: false });

  useEffect(() => {
    let alive = true;
    void Promise.all([device.loadLastPlan(), device.loadLastShoppingList()]).then(
      ([plan, shopping]) => alive && setSaved({ plan: plan !== null, shopping: shopping !== null }),
    );
    return () => {
      alive = false;
    };
  }, [device]);

  return (
    <Screen>
      <Heading>{t('setup.title')}</Heading>
      <Body>{t('setup.intro')}</Body>
      <ServerForm submitLabel={t('setup.start')} onSaved={() => router.replace('/catalog')} />
      {(saved.plan || saved.shopping) && (
        <View style={styles.section}>
          <Body muted>{t('setup.saved')}</Body>
          {saved.plan && (
            <Button
              variant="link"
              label={t('setup.savedPlan')}
              onPress={() => router.push('/saved/plan')}
            />
          )}
          {saved.shopping && (
            <Button
              variant="link"
              label={t('setup.savedShopping')}
              onPress={() => router.push('/saved/shopping')}
            />
          )}
        </View>
      )}
    </Screen>
  );
}
