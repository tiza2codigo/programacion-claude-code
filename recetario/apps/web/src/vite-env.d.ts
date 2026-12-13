/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origen de la API publicada; solo en `vite build --mode pages` (D22). */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
