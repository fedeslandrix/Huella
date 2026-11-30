import { NextRequest, NextResponse } from 'next/server';
import {
  getServerApiUrl,
  isServerMockMode,
  SESSION_COOKIE_NAME,
} from '@/lib/config';
import {
  buildSessionCookieOptions,
  getExpectedOrigin,
  isAllowedBffRoute,
  isPublicBffRoute,
  isSecureRequest,
  isValidCsrfOrigin,
} from '@/lib/bff-security';
import { handleMockBff } from '@/lib/mock-store';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function problemResponse(status: number, code: string, title: string, detail: string) {
  return NextResponse.json(
    { type: 'about:blank', title, status, detail, code },
    {
      status,
      headers: { 'content-type': 'application/problem+json' },
    },
  );
}

async function handleBff(
  request: NextRequest,
  context: { params: { path: string[] } },
) {
  const method = request.method.toUpperCase();
  const segments = context.params?.path ?? [];

  if (!isAllowedBffRoute(method, segments)) {
    return problemResponse(
      403,
      'BFF_ROUTE_NOT_ALLOWED',
      'Forbidden',
      'Ruta o método no permitido por el BFF.',
    );
  }

  const expectedOrigin = getExpectedOrigin(
    request.nextUrl.origin,
    request.headers.get('host'),
    request.headers.get('x-forwarded-host'),
    request.headers.get('x-forwarded-proto'),
  );

  if (
    MUTATING_METHODS.has(method) &&
    !isValidCsrfOrigin(request.headers.get('origin'), expectedOrigin)
  ) {
    return problemResponse(
      403,
      'FORBIDDEN_ORIGIN',
      'Forbidden',
      'Origen de solicitud no permitido.',
    );
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const isPublic = isPublicBffRoute(method, segments);

  if (!token && !isPublic) {
    return problemResponse(
      401,
      'UNAUTHORIZED',
      'Unauthorized',
      'Sesión no iniciada o vencida.',
    );
  }

  if (isServerMockMode()) {
    let parsedBody: unknown = undefined;
    if (method !== 'GET' && method !== 'HEAD') {
      const raw = await request.text();
      if (raw.length > 0) {
        try {
          parsedBody = JSON.parse(raw);
        } catch {
          return problemResponse(
            400,
            'VALIDATION_ERROR',
            'Bad Request',
            'Cuerpo JSON inválido.',
          );
        }
      }
    }

    const mock = handleMockBff(
      method,
      segments,
      request.nextUrl.searchParams,
      parsedBody,
    );

    if (mock.status === 204) {
      return new NextResponse(null, { status: 204 });
    }

    return NextResponse.json(mock.body ?? null, {
      status: mock.status,
      headers: {
        'content-type':
          mock.contentType ||
          (mock.status >= 400 ? 'application/problem+json' : 'application/json'),
      },
    });
  }

  const encodedPath = segments.map((s) => encodeURIComponent(s)).join('/');
  const search = request.nextUrl.search || '';
  const targetUrl = `${getServerApiUrl()}/${encodedPath}${search}`;

  const upstreamHeaders: Record<string, string> = {
    accept: 'application/json, application/problem+json',
  };

  if (token) {
    upstreamHeaders.authorization = `Bearer ${token}`;
  }

  let bodyText: string | undefined;
  if (method !== 'GET' && method !== 'HEAD') {
    const raw = await request.text();
    if (raw.length > 0) {
      bodyText = raw;
      upstreamHeaders['content-type'] =
        request.headers.get('content-type') || 'application/json';
    }
  }

  let upstream: Response;
  try {
    upstream = await fetch(targetUrl, {
      method,
      headers: upstreamHeaders,
      body: bodyText,
      cache: 'no-store',
    });
  } catch {
    return problemResponse(
      503,
      'UPSTREAM_UNAVAILABLE',
      'Service Unavailable',
      'No se pudo conectar con el backend.',
    );
  }

  const secure = isSecureRequest(request.url, request.headers.get('x-forwarded-proto'));

  if (upstream.status === 204) {
    return new NextResponse(null, { status: 204 });
  }

  const responseText = await upstream.text();
  const contentType =
    upstream.headers.get('content-type') ||
    (upstream.ok ? 'application/json' : 'application/problem+json');

  const response = new NextResponse(responseText, {
    status: upstream.status,
    headers: { 'content-type': contentType },
  });

  // Ante 401 del backend, limpiar la cookie httpOnly de sesión.
  if (upstream.status === 401) {
    response.cookies.set(SESSION_COOKIE_NAME, '', {
      ...buildSessionCookieOptions(0, secure),
      maxAge: 0,
    });
  }

  return response;
}

export const GET = handleBff;
export const POST = handleBff;
export const PUT = handleBff;
export const PATCH = handleBff;
export const DELETE = handleBff;

