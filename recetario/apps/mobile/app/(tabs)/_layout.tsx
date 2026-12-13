import { Redirect, Tabs } from 'expo-router';
import type { MessageKey } from '@recetario/client';
import { useAppSettings } from '../../src/app-state.tsx';
import { colors } from '../../src/components/ui.tsx';
import { useI18n } from '../../src/i18n.tsx';

const TABS: ReadonlyArray<{ name: string; label: MessageKey }> = [
  { name: 'catalog', label: 'nav.catalog' },
  { name: 'plan', label: 'nav.plan' },
  { name: 'shopping', label: 'nav.shopping' },
  { name: 'fridge', label: 'nav.fridge' },
  { name: 'settings', label: 'nav.settings' },
];

export default function TabsLayout() {
  const { t } = useI18n();
  const { serverUrl } = useAppSettings();
  // Sin dirección no se usa nada más que lo guardado en el dispositivo (CA-08.1).
  if (!serverUrl) return <Redirect href="/setup" />;
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: colors.accent, headerTitle: t('app.title') }}>
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{ title: t(tab.label), tabBarAccessibilityLabel: t(tab.label) }}
        />
      ))}
    </Tabs>
  );
}
