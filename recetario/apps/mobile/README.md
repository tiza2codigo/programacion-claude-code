# App móvil (Expo)

Cliente fino del servidor de casa (M1–M4 de `docs/TASKS.md`): catálogo y receta, plan de la casa, lista de la compra, foto de la nevera con su corrección, y Ajustes (dirección del servidor, idioma y alergias de la casa). Toda la lógica está en `services/api`; los datos, textos y formato salen de `packages/client`.

## Comandos

```sh
pnpm --filter @recetario/mobile start     # servidor de desarrollo de Expo
pnpm --filter @recetario/mobile test      # tipos + Jest
pnpm --filter @recetario/mobile export    # empaqueta iOS y Android en dist/
```

La app se instala con un build local (`npx expo run:android` o `npx expo run:ios`), sin cuentas (D18).

## Cómo está hecha

- **Rutas** (`app/`, Expo Router): pestañas Catálogo, Plan, Compra, Nevera y Ajustes; `recipe/[id]`; `setup` (primera vez, CA-08.1) y `saved/plan` y `saved/shopping`, para consultar lo guardado sin dirección del servidor.
- **Pantallas** (`src/screens/`): las mismas reglas que la web, con componentes de React Native.
- **Dirección e idioma** se guardan en el dispositivo con AsyncStorage (`src/app-state.tsx`). Sin dirección, el cliente de la API no sale a la red y el plan y la compra se ven desde la copia del dispositivo.
- **Foto** (`src/photo.ts`): `expo-image-picker` deja una copia comprimida en la caché de la app; se envía solo a `/vision/detect` del servidor de casa y se borra al terminar, bien o mal (CA-09.5). Nunca se borra nada fuera de esa caché.
- **http solo en la red de casa** (D16): en iOS, `NSAllowsLocalNetworking`; en Android se permite el tráfico sin cifrar (`usesCleartextTraffic`) y es la app la que rechaza direcciones http que no son de la red local (`isAllowedServerUrl` en `packages/client`).
- **Una sola copia de React**: Expo SDK 58 fija React 19.3.0 y `packages/client` usa la de la web. `metro.config.js` y `jest.config.js` hacen que React y TanStack Query se resuelvan siempre desde la app móvil.

## Tests

Jest + React Native Testing Library sobre la app entera (`renderRouter` con las rutas de `app/`), con los mocks MSW del contrato. Dos detalles del montaje:

- MSW 3 solo se publica como ESM; `jest/msw-bundle.js` lo empaqueta en CommonJS con esbuild para Jest (se genera una vez en `node_modules/.cache`).
- `fetch` no sale por la red: `src/test/server.ts` pide la respuesta directamente a los handlers de MSW, porque `renderRouter` activa temporizadores falsos y la interceptación por sockets dejaba conexiones a medias entre tests.
