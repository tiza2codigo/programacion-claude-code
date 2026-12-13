import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppProvider } from '../src/app-state.tsx';
import { useI18n } from '../src/i18n.tsx';

function RootStack() {
  const { t } = useI18n();
  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: t('app.title') }} />
        <Stack.Screen name="setup" options={{ title: t('app.title') }} />
        <Stack.Screen name="recipe/[id]" options={{ title: '' }} />
        <Stack.Screen name="saved/plan" options={{ title: t('nav.plan') }} />
        <Stack.Screen name="saved/shopping" options={{ title: t('nav.shopping') }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <AppProvider>
      <RootStack />
    </AppProvider>
  );
}
