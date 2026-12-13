/**
 * Estado de la app móvil: la dirección del servidor de casa (HU-08) y el idioma (HU-13), que se
 * guardan en el dispositivo (AsyncStorage, D19), y los proveedores de `@recetario/client`.
 *
 * Sin dirección configurada, el cliente de la API no sale a la red: cada petición falla como
 * «sin conexión», y así el plan y la lista de la compra se ven desde la copia del dispositivo
 * (CA-08.1, CA-05.3, CA-06.8).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { focusManager } from '@tanstack/react-query';
import { getLocales } from 'expo-localization';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import {
  RecetarioProvider,
  createApiClient,
  createDeviceStore,
  createFridgeStore,
  createQueryClient,
  createSettingsStore,
  defaultLanguage,
  type ApiClient,
  type DeviceStore,
  type KeyValueStorage,
  type Language,
} from '@recetario/client';
import { I18nProvider } from './i18n.tsx';

type AppSettings = {
  /** Origen del servidor de casa, o `null` si aún no se ha configurado (CA-08.1). */
  serverUrl: string | null;
  saveServerUrl: (origin: string) => Promise<void>;
  device: DeviceStore;
};

const AppSettingsContext = createContext<AppSettings | null>(null);

/** Origen que no existe (`.invalid`): sin dirección, ninguna petición llega a salir. */
const UNCONFIGURED_ORIGIN = 'http://unconfigured.invalid';
const unconfiguredFetch: typeof fetch = () =>
  Promise.reject(new TypeError('Todavía no hay dirección del servidor de casa'));

function apiFor(serverUrl: string | null): ApiClient {
  return serverUrl
    ? createApiClient({ baseUrl: serverUrl })
    : createApiClient({ baseUrl: UNCONFIGURED_ORIGIN, fetch: unconfiguredFetch });
}

/** Al volver a la app, TanStack Query vuelve a pedir lo que se ve (CA-05.4). */
function useAppFocus() {
  useEffect(() => {
    focusManager.setEventListener((setFocused) => {
      const subscription = AppState.addEventListener('change', (state) =>
        setFocused(state === 'active'),
      );
      return () => subscription.remove();
    });
  }, []);
}

export function AppProvider({
  storage = AsyncStorage,
  systemLanguages = () => getLocales().map((locale) => locale.languageTag),
  children,
}: {
  storage?: KeyValueStorage;
  systemLanguages?: () => readonly string[];
  children: ReactNode;
}) {
  const settings = useMemo(() => createSettingsStore(storage), [storage]);
  const device = useMemo(() => createDeviceStore(storage), [storage]);
  const [fridge] = useState(createFridgeStore);
  const [queryClient] = useState(createQueryClient);
  const [loaded, setLoaded] = useState<{ serverUrl: string | null; language: Language } | null>(
    null,
  );
  useAppFocus();

  useEffect(() => {
    let alive = true;
    void Promise.all([settings.loadServerUrl(), settings.loadLanguage()]).then(
      ([serverUrl, language]) => {
        if (alive) {
          setLoaded({ serverUrl, language: language ?? defaultLanguage(systemLanguages()) });
        }
      },
    );
    return () => {
      alive = false;
    };
    // Solo al abrir la app: `systemLanguages` no cambia mientras está abierta.
  }, [settings]);

  const serverUrl = loaded?.serverUrl ?? null;
  const api = useMemo(() => apiFor(serverUrl), [serverUrl]);

  // Con otra dirección, lo que había en memoria era de otro servidor: se vuelve a pedir todo.
  // La primera, la que se lee del dispositivo al abrir la app, no es un cambio.
  const previousUrl = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!loaded) return;
    if (previousUrl.current !== undefined && previousUrl.current !== serverUrl) {
      void queryClient.resetQueries();
    }
    previousUrl.current = serverUrl;
  }, [loaded, serverUrl, queryClient]);

  const saveServerUrl = useCallback(
    async (origin: string) => {
      await settings.saveServerUrl(origin);
      setLoaded((current) => current && { ...current, serverUrl: origin });
    },
    [settings],
  );

  const setLanguage = useCallback(
    (language: Language) => {
      void settings.saveLanguage(language);
      setLoaded((current) => current && { ...current, language });
    },
    [settings],
  );

  const value = useMemo(
    () => ({ serverUrl, saveServerUrl, device }),
    [serverUrl, saveServerUrl, device],
  );

  // Hasta leer los ajustes del dispositivo no se sabe ni el idioma ni si hay servidor.
  if (!loaded) return null;

  return (
    <AppSettingsContext value={value}>
      <I18nProvider language={loaded.language} onChangeLanguage={setLanguage}>
        <RecetarioProvider api={api} device={device} fridge={fridge} queryClient={queryClient}>
          {children}
        </RecetarioProvider>
      </I18nProvider>
    </AppSettingsContext>
  );
}

export function useAppSettings(): AppSettings {
  const context = useContext(AppSettingsContext);
  if (!context) throw new Error('useAppSettings() necesita un <AppProvider>.');
  return context;
}
