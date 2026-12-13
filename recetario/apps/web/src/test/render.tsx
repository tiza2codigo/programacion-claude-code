import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import {
  RecetarioProvider,
  createApiClient,
  createDeviceStore,
  createFridgeStore,
  createQueryClient,
  memoryStorage,
  type Language,
} from '@recetario/client';
import { App } from '../App.tsx';
import { I18nProvider } from '../i18n.tsx';

/** Dirección del servidor de casa en los tests (D21). */
export const BASE_URL = 'http://localhost:8080';

export function renderApp(
  language: Language,
  path = '/',
  { storage = memoryStorage(), fridge = createFridgeStore(), vision = true } = {},
) {
  const queryClient = createQueryClient();
  const result = render(
    <I18nProvider initialLanguage={language}>
      <RecetarioProvider
        api={createApiClient({ baseUrl: BASE_URL })}
        device={createDeviceStore(storage)}
        fridge={fridge}
        queryClient={queryClient}
      >
        <MemoryRouter initialEntries={[path]}>
          <App vision={vision} />
        </MemoryRouter>
      </RecetarioProvider>
    </I18nProvider>,
  );
  return { ...result, storage, fridge, queryClient };
}
