// Pruebas de pantalla del móvil: Jest + React Native Testing Library + MSW (arquitectura §6).
const { mswBundle } = require('./jest/msw-bundle.js');

// `@recetario/client` trae su propia copia de React (19.3.1, la de la web) y, con ella, de
// TanStack Query; Expo SDK 58 fija React 19.3.0. Una sola copia de cada uno, la del móvil, para
// que los hooks compartidos usen el mismo React y el mismo QueryClient que las pantallas.
// `metro.config.js` hace lo mismo al empaquetar.
const singletons = ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', '@tanstack/react-query'];

const escape = (name) => name.replace(/[/.]/g, '\\$&');
const msw = mswBundle();

module.exports = {
  preset: 'jest-expo',
  testEnvironment: '<rootDir>/jest/environment.js',
  setupFiles: ['<rootDir>/src/test/web-globals.ts'],
  setupFilesAfterEnv: ['<rootDir>/src/test/setup.ts'],
  testMatch: ['<rootDir>/src/**/*.test.{ts,tsx}'],
  // `renderRouter` carga las rutas dentro del primer test de cada fichero. Sin la caché de Jest
  // (siempre en la CI) transformar React Native y Expo Router pasa de los 5 s por defecto, ese
  // test falla y arrastra a los demás.
  testTimeout: 30000,
  moduleNameMapper: {
    ...Object.fromEntries(singletons.map((name) => [`^${escape(name)}$`, require.resolve(name)])),
    '^msw$': msw,
    '^msw/node$': msw,
  },
  // Con pnpm los paquetes viven en `node_modules/.pnpm/<paquete>@<versión>/node_modules/...`.
  transformIgnorePatterns: [
    'node_modules/(?!(?:\\.pnpm/[^/]+/node_modules/)?(?:(?:jest-)?react-native|@react-native(?:-community)?|expo(?:nent)?|@expo(?:nent)?/.*|react-navigation|@react-navigation/.*|standard-navigation|@recetario/.*))',
    '/\\.cache/msw-jest/',
  ],
};
