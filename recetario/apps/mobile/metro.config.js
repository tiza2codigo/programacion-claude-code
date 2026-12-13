// Metro con la configuración de Expo para monorepos (detecta el workspace de pnpm).
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// `@recetario/client` trae su propia copia de React (la de la web) y de TanStack Query. En la app
// tiene que haber una sola, la del móvil (Expo SDK 58 fija React 19.3.0), o los hooks
// compartidos fallan. `jest.config.js` hace lo mismo en los tests.
const SINGLETONS = ['react', '@tanstack/react-query'];
const fromMobile = path.join(__dirname, 'package.json');
const upstream = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = upstream ?? context.resolveRequest;
  const shared = SINGLETONS.some((name) => moduleName === name || moduleName.startsWith(`${name}/`));
  return resolve(shared ? { ...context, originModulePath: fromMobile } : context, moduleName, platform);
};

module.exports = config;
