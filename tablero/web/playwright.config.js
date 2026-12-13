import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

const here = path.dirname(fileURLToPath(import.meta.url))
const apiDir = path.resolve(here, '../api')

// Puertos propios para no chocar con los servidores de desarrollo.
const API_PORT = 8001
const WEB_PORT = 5174
const TEST_DB = path.join(os.tmpdir(), 'tablero-e2e.db')

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1, // las pruebas comparten la base de datos
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // API con una base de datos de pruebas nueva en cada ejecución
      command: `uv run python -m api.seed --new && uv run fastapi run src/api/main.py --port ${API_PORT}`,
      cwd: apiDir,
      env: { DATABASE_URL: `sqlite:///${TEST_DB}` },
      url: `http://127.0.0.1:${API_PORT}/docs`,
      reuseExistingServer: false,
      timeout: 300_000,
    },
    {
      // --bypass-lock: permite pasar las pruebas con `npm run dev` abierto
      command: `npx vite --port ${WEB_PORT} --strictPort --bypass-lock`,
      cwd: here,
      env: { API_URL: `http://127.0.0.1:${API_PORT}` },
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
})
