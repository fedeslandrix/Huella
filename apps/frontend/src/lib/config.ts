export const SESSION_COOKIE_NAME = 'huella_session';

export const DEFAULT_TIMEZONE = 'America/Argentina/Buenos_Aires';

export const HISTORY_ROUTES_VARIANT = 'history-routes';

export const PAIRING_POLL_INTERVAL_MS = 5000;

export const DEFAULT_TRIPS_DAYS = 30;

export const DEFAULT_PAGE_LIMIT = 20;

/**
 * Flag de modo mock (true | false) controlada por variable de entorno.
 * Cuando es true, el BFF y el adaptador del mapa responden con datos simulados
 * para probar toda la interfaz sin necesitar backend ni Ovenbird Cloud.
 */
export const MOCK_MODE = process.env.NEXT_PUBLIC_MOCK_MODE === 'true';

export function isServerMockMode(): boolean {
  return (
    process.env.MOCK_MODE === 'true' ||
    process.env.NEXT_PUBLIC_MOCK_MODE === 'true'
  );
}

/**
 * Ruta de creación de códigos de emparejamiento (Sección 11 de la especificación).
 * Se mantiene centralizada para cambiar entre /pairing-codes y /pairingcodes
 * sin modificar ningún componente.
 */
export const PAIRING_CODES_PATH = normalizePath(
  process.env.NEXT_PUBLIC_PAIRING_CODES_PATH || '/pairing-codes',
);

export const OVENBIRD_URL = (
  process.env.NEXT_PUBLIC_OVENBIRD_URL || 'http://localhost:4000'
).replace(/\/+$/, '');

export function normalizePath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed) return '/';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

/**
 * URL base del backend NestJS (incluye /api/v1). Solo se ejecuta en el servidor (BFF).
 * Soporta API_URL (spec frontend) y NEXT_PUBLIC_API_URL (spec interoperabilidad).
 */
export function getServerApiUrl(): string {
  const raw =
    process.env.API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://localhost:3001/api/v1';
  return raw.replace(/\/+$/, '');
}

/**
 * Construye una URL relativa hacia el BFF de Next.js (/api/bff/...) con query params opcionales.
 */
export function buildBffUrl(
  path: string,
  query?: Record<string, string | number | boolean | undefined | null>,
): string {
  const cleanPath = path.replace(/^\/+/, '');
  const base = `/api/bff/${cleanPath}`;

  if (!query) return base;

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, String(value));
    }
  }

  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}
