/**
 * Dónde se va a servir la web, decidido al construirla (D22):
 *
 * - **Servidor de casa** (`vite build`, por defecto): la sirve Caddy junto a la API, en el mismo
 *   origen (D14). Con foto de la nevera.
 * - **Versión publicada** (`vite build --mode pages`): la sirve GitHub Pages en una subcarpeta y
 *   habla con la API publicada en otra dirección, `VITE_API_URL`. Sin servicio de visión, porque
 *   necesita el modelo local: la nevera se escribe a mano.
 */

export type Deployment = {
  /** Origen de la API. */
  apiBaseUrl: string;
  /** Si hay servicio de visión para analizar la foto de la nevera. */
  vision: boolean;
  /**
   * Rutas con `#` (`…/recetario/#/plan`). GitHub Pages no sabe devolver `index.html` en las
   * rutas de una subcarpeta, así que al recargar `…/recetario/plan` daría 404.
   */
  hashRouter: boolean;
};

export function deploymentFor(
  mode: string,
  apiUrl: string | undefined,
  origin: string,
): Deployment {
  if (mode === 'pages') {
    if (!apiUrl) throw new Error('La versión publicada necesita VITE_API_URL.');
    return { apiBaseUrl: apiUrl, vision: false, hashRouter: true };
  }
  return { apiBaseUrl: apiUrl || origin, vision: true, hashRouter: false };
}
