/**
 * Dirección del servidor de casa en el móvil (HU-08). La web no la necesita: usa su propio origen
 * (D14, CA-08.1). Aquí solo se lee lo que escribe la persona y se pregunta al servidor cómo está;
 * no hay reglas de negocio.
 */
import { createApiClient, type ApiClient } from '../api/client.ts';

/**
 * Resultado de «Probar conexión» (CA-08.2). En `vision-unavailable` y `no-model` todo funciona
 * salvo la foto (RNF-3).
 */
export type ConnectionStatus = 'connected' | 'server-unreachable' | 'vision-unavailable' | 'no-model';

/**
 * Convierte lo que se escribe en el campo («servidor:8080», «http://casa.local/») en un
 * origen (`http://servidor:8080`). Sin esquema se entiende `http`, que es lo que sirve el
 * servidor de casa (D16). Devuelve `null` si no es una dirección http(s) sin ruta.
 */
export function normalizeServerUrl(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!url.hostname || url.username || url.password) return null;
  if (url.pathname.replace(/\/+$/, '') !== '' || url.search || url.hash) return null;
  return url.origin;
}

/** 127/8, 10/8, 172.16/12, 192.168/16 y 169.254/16. */
function isPrivateIpv4(host: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  const [a, b] = [Number(match[1]), Number(match[2])];
  if ([a, b, Number(match[3]), Number(match[4])].some((octet) => octet > 255)) return false;
  return (
    a === 127 ||
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

function isLocalIpv6(host: string): boolean {
  const bare = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (!bare.includes(':')) return false;
  return bare === '::1' || /^f[cd][\da-f]{2}:/.test(bare) || /^fe[89ab][\da-f]:/.test(bare);
}

const LOCAL_SUFFIXES = ['.local', '.lan', '.home', '.home.arpa', '.internal', '.localhost'];

/**
 * ¿Está la dirección en la red de casa? `localhost`, IPs privadas, nombres de un solo nivel
 * («servidor») y los dominios locales habituales (`.local`, `.lan`, `.home.arpa`…).
 */
export function isLocalNetworkUrl(origin: string): boolean {
  let host: string;
  try {
    host = new URL(origin).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (host === 'localhost' || isPrivateIpv4(host) || isLocalIpv6(host)) return true;
  if (/^\d+(\.\d+)*$/.test(host)) return false;
  if (!host.includes('.')) return true;
  return LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

/**
 * El móvil solo habla http sin cifrar con la red de casa (D16); con https vale cualquier nombre,
 * por ejemplo uno que la casa resuelve con su propio DNS.
 */
export function isAllowedServerUrl(origin: string): boolean {
  return origin.startsWith('https://') || isLocalNetworkUrl(origin);
}

/** Pregunta a la API y al servicio de visión de `baseUrl` cómo están (CA-08.2). */
export async function checkConnection(
  baseUrlOrApi: string | ApiClient,
  { signal, fetch }: { signal?: AbortSignal; fetch?: typeof globalThis.fetch } = {},
): Promise<ConnectionStatus> {
  const api =
    typeof baseUrlOrApi === 'string'
      ? createApiClient({ baseUrl: baseUrlOrApi, ...(fetch && { fetch }) })
      : baseUrlOrApi;
  try {
    const health = await api.getHealth(signal);
    if (health.status !== 'ok') return 'server-unreachable';
  } catch (error) {
    if (signal?.aborted) throw error;
    // Un error de red o una respuesta que no es de la API: ahí no está el servidor de casa.
    return 'server-unreachable';
  }
  try {
    const vision = await api.getVisionHealth(signal);
    if (vision.status === 'ok') return 'connected';
    return vision.status === 'no-model' ? 'no-model' : 'vision-unavailable';
  } catch (error) {
    if (signal?.aborted) throw error;
    // `vision` parado (el proxy responde 502) o sin respuesta: el resto funciona (RNF-3).
    return 'vision-unavailable';
  }
}
