const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;

interface RouteRule {
  methods: ReadonlySet<string>;
  match: (segments: string[]) => boolean;
}

/**
 * Allowlist explícita del BFF según el contrato común + variante history-routes.
 * El proxy nunca debe reenviar rutas arbitrarias hacia NestJS.
 */
const BFF_ALLOWLIST: RouteRule[] = [
  // GET /auth/me
  {
    methods: new Set(['GET']),
    match: (s) => s.length === 2 && s[0] === 'auth' && s[1] === 'me',
  },
  // GET /capabilities
  {
    methods: new Set(['GET']),
    match: (s) => s.length === 1 && s[0] === 'capabilities',
  },
  // GET /pets, POST /pets
  {
    methods: new Set(['GET', 'POST']),
    match: (s) => s.length === 1 && s[0] === 'pets',
  },
  // GET /pets/:petId, PATCH /pets/:petId, DELETE /pets/:petId
  {
    methods: new Set(['GET', 'PATCH', 'DELETE']),
    match: (s) => s.length === 2 && s[0] === 'pets' && SAFE_ID.test(s[1]),
  },
  // PUT /pets/:petId/device, DELETE /pets/:petId/device
  {
    methods: new Set(['PUT', 'DELETE']),
    match: (s) =>
      s.length === 3 &&
      s[0] === 'pets' &&
      SAFE_ID.test(s[1]) &&
      s[2] === 'device',
  },
  // POST /pairing-codes y POST /pairingcodes (ambas variantes de la sección 11)
  {
    methods: new Set(['POST']),
    match: (s) =>
      s.length === 1 && (s[0] === 'pairing-codes' || s[0] === 'pairingcodes'),
  },
  // GET /devices
  {
    methods: new Set(['GET']),
    match: (s) => s.length === 1 && s[0] === 'devices',
  },
  // POST /embed-token
  {
    methods: new Set(['POST']),
    match: (s) => s.length === 1 && s[0] === 'embed-token',
  },
  // Variante Grupo 5: GET /pets/:petId/trips
  {
    methods: new Set(['GET']),
    match: (s) =>
      s.length === 3 &&
      s[0] === 'pets' &&
      SAFE_ID.test(s[1]) &&
      s[2] === 'trips',
  },
  // Variante Grupo 5: GET /pets/:petId/trips/:tripId
  {
    methods: new Set(['GET']),
    match: (s) =>
      s.length === 4 &&
      s[0] === 'pets' &&
      SAFE_ID.test(s[1]) &&
      s[2] === 'trips' &&
      SAFE_ID.test(s[3]),
  },
  // Variante Grupo 5: GET /pets/:petId/stats
  {
    methods: new Set(['GET']),
    match: (s) =>
      s.length === 3 &&
      s[0] === 'pets' &&
      SAFE_ID.test(s[1]) &&
      s[2] === 'stats',
  },
];

export function isAllowedBffRoute(method: string, segments: string[]): boolean {
  if (!segments.length) return false;
  if (segments.some((seg) => !seg || seg === '.' || seg === '..' || seg.includes('/'))) {
    return false;
  }

  const normalizedMethod = method.toUpperCase();
  return BFF_ALLOWLIST.some(
    (rule) => rule.methods.has(normalizedMethod) && rule.match(segments),
  );
}

export function isPublicBffRoute(method: string, segments: string[]): boolean {
  return (
    method.toUpperCase() === 'GET' &&
    segments.length === 1 &&
    segments[0] === 'capabilities'
  );
}

/**
 * Determina el origen esperado de la app usando Host / X-Forwarded-*.
 * Evita falsos 403 cuando Next.js escucha en 0.0.0.0 (por ejemplo en Docker)
 * y `request.nextUrl.origin` resuelve a `http://0.0.0.0:3000`.
 */
export function getExpectedOrigin(
  fallbackOrigin: string,
  hostHeader: string | null,
  forwardedHost?: string | null,
  forwardedProto?: string | null,
): string {
  const host = (forwardedHost || hostHeader)?.split(',')[0].trim();
  if (!host) return fallbackOrigin;

  let protocol = 'http:';
  if (forwardedProto) {
    const firstProto = forwardedProto.split(',')[0].trim();
    if (firstProto === 'http' || firstProto === 'https') {
      protocol = `${firstProto}:`;
    }
  } else {
    try {
      protocol = new URL(fallbackOrigin).protocol;
    } catch {
      protocol = 'http:';
    }
  }

  try {
    return new URL(`${protocol}//${host}`).origin;
  } catch {
    return fallbackOrigin;
  }
}

/**
 * Protección CSRF para operaciones mutantes: valida que el header Origin
 * coincida con el origen de la propia aplicación.
 */
export function isValidCsrfOrigin(
  originHeader: string | null,
  expectedOrigin: string,
): boolean {
  // Si no hay Origin (ej. llamadas same-origin sin Origin o tests curl sin Origin),
  // en navegadores modernos los fetch mutantes siempre envían Origin.
  if (!originHeader) return true;
  try {
    return new URL(originHeader).origin === new URL(expectedOrigin).origin;
  } catch {
    return false;
  }
}

export function isSecureRequest(requestUrl: string, forwardedProto: string | null): boolean {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim() === 'https';
  }
  try {
    return new URL(requestUrl).protocol === 'https:';
  } catch {
    return process.env.NODE_ENV === 'production';
  }
}

export function buildSessionCookieOptions(maxAgeSeconds: number | undefined, secure: boolean) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    secure,
    maxAge: typeof maxAgeSeconds === 'number' && maxAgeSeconds > 0 ? maxAgeSeconds : 3600,
  };
}

