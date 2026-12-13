import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import {
  RecetarioProvider,
  createApiClient,
  createDeviceStore,
  createFridgeStore,
  createQueryClient,
  memoryStorage,
  type KeyValueStorage,
} from '@recetario/client';
import { App } from './App.tsx';
import { I18nProvider } from './i18n.tsx';

const root = document.getElementById('root');
if (!root) throw new Error('Falta el elemento #root en index.html.');

/** `localStorage` si el navegador lo deja usar; si no, memoria (la app sigue en línea). */
function deviceStorage(): KeyValueStorage {
  try {
    return window.localStorage;
  } catch {
    return memoryStorage();
  }
}

// La web habla con el servidor desde el que se abre (D14, CA-08.1).
const api = createApiClient({ baseUrl: window.location.origin });

createRoot(root).render(
  <StrictMode>
    <I18nProvider>
      <RecetarioProvider
        api={api}
        device={createDeviceStore(deviceStorage())}
        fridge={createFridgeStore()}
        queryClient={createQueryClient()}
      >
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </RecetarioProvider>
    </I18nProvider>
  </StrictMode>,
);
