import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router';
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
import { deploymentFor } from './deployment.ts';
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

// En casa, la web habla con el servidor desde el que se abre (D14, CA-08.1); la versión publicada,
// con la API publicada (D22).
const deployment = deploymentFor(
  import.meta.env.MODE,
  import.meta.env.VITE_API_URL,
  window.location.origin,
);
const api = createApiClient({ baseUrl: deployment.apiBaseUrl });
const Router = deployment.hashRouter ? HashRouter : BrowserRouter;

createRoot(root).render(
  <StrictMode>
    <I18nProvider>
      <RecetarioProvider
        api={api}
        device={createDeviceStore(deviceStorage())}
        fridge={createFridgeStore()}
        queryClient={createQueryClient()}
      >
        <Router>
          <App vision={deployment.vision} />
        </Router>
      </RecetarioProvider>
    </I18nProvider>
  </StrictMode>,
);
