import { mockFetch, resetRequests, server } from './server.ts';

// AsyncStorage en memoria (el del paquete para Jest): la dirección, el idioma y las copias sin
// conexión se guardan ahí como en el dispositivo.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeAll(() => {
  globalThis.fetch = mockFetch;
});

afterEach(() => {
  server.resetHandlers();
  resetRequests();
});
