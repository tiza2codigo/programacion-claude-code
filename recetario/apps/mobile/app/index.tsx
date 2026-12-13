import { Redirect } from 'expo-router';
import { useAppSettings } from '../src/app-state.tsx';

/** Sin dirección del servidor de casa, lo primero es pedirla (CA-08.1). */
export default function Index() {
  const { serverUrl } = useAppSettings();
  return <Redirect href={serverUrl ? '/catalog' : '/setup'} />;
}
