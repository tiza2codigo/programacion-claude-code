/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

/**
 * La versión publicada (`vite build --mode pages`, D22) necesita la dirección de la API publicada
 * en `VITE_API_URL`: un origen http(s), sin ruta. Si falta o no lo es, no se construye.
 */
function publishedApiUrl(mode: string): void {
  const value = loadEnv(mode, process.cwd(), 'VITE_').VITE_API_URL ?? '';
  let url: URL | null = null;
  try {
    url = new URL(value);
  } catch {
    // se informa abajo
  }
  const isOrigin = url && /^https?:$/.test(url.protocol) && url.pathname === '/' && !url.search;
  if (!isOrigin || url?.hash || url?.username) {
    throw new Error(
      `VITE_API_URL debe ser el origen de la API publicada (https://…, sin ruta); es «${value}».`,
    );
  }
}

// En el servidor de casa, Caddy sirve la web y la API desde el mismo origen (D14). En desarrollo,
// Vite reenvía `/api` a la API local y `/vision` al servicio de visión local, como haría Caddy.
// La versión publicada se sirve en una subcarpeta de GitHub Pages: rutas relativas (`base: './'`).
export default defineConfig(({ command, mode }) => {
  if (command === 'build' && mode === 'pages') publishedApiUrl(mode);
  return {
    base: mode === 'pages' ? './' : '/',
    plugins: [react()],
    server: {
      proxy: {
        '/api': 'http://localhost:8000',
        '/vision': 'http://localhost:8001',
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
    },
  };
});
