import { NextRequest, NextResponse } from 'next/server';
import {
  getServerApiUrl,
  isServerMockMode,
  SESSION_COOKIE_NAME,
} from '@/lib/config';
import {
  buildSessionCookieOptions,
  getExpectedOrigin,
  isSecureRequest,
  isValidCsrfOrigin,
} from '@/lib/bff-security';
import { handleMockAuth } from '@/lib/mock-store';
import type { AuthToken } from '@/lib/types';

function problemResponse(status: number, code: string, title: string, detail: string) {
  return NextResponse.json(
    { type: 'about:blank', title, status, detail, code },
    {
      status,
      headers: { 'content-type': 'application/problem+json' },
    },
  );
}

export async function POST(request: NextRequest) {
  const expectedOrigin = getExpectedOrigin(
    request.nextUrl.origin,
    request.headers.get('host'),
    request.headers.get('x-forwarded-host'),
    request.headers.get('x-forwarded-proto'),
  );
  if (!isValidCsrfOrigin(request.headers.get('origin'), expectedOrigin)) {
    return problemResponse(
      403,
      'FORBIDDEN_ORIGIN',
      'Forbidden',
      'Origen de solicitud no permitido.',
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return problemResponse(400, 'VALIDATION_ERROR', 'Bad Request', 'Cuerpo JSON inválido.');
  }

  if (isServerMockMode()) {
    const mock = handleMockAuth('login', body);
    if (mock.status >= 400) {
      return NextResponse.json(mock.body, {
        status: mock.status,
        headers: { 'content-type': mock.contentType || 'application/problem+json' },
      });
    }
    const tokenData = mock.body as AuthToken;
    const secure = isSecureRequest(request.url, request.headers.get('x-forwarded-proto'));
    const response = NextResponse.json(
      { authenticated: true, expiresIn: tokenData.expiresIn },
      { status: 200 },
    );
    response.cookies.set(
      SESSION_COOKIE_NAME,
      tokenData.accessToken,
      buildSessionCookieOptions(tokenData.expiresIn, secure),
    );
    return response;
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${getServerApiUrl()}/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, application/problem+json',
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    return problemResponse(
      503,
      'UPSTREAM_UNAVAILABLE',
      'Service Unavailable',
      'No se pudo conectar con el servidor de autenticación.',
    );
  }

  const text = await upstream.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!upstream.ok) {
    if (parsed && typeof parsed === 'object') {
      return NextResponse.json(parsed, {
        status: upstream.status,
        headers: {
          'content-type':
            upstream.headers.get('content-type') || 'application/problem+json',
        },
      });
    }
    return problemResponse(
      upstream.status,
      upstream.status === 401 ? 'INVALID_CREDENTIALS' : 'UNKNOWN_ERROR',
      upstream.statusText || 'Error',
      'No se pudo iniciar sesión.',
    );
  }

  const tokenData = parsed as Partial<AuthToken> | null;
  if (!tokenData?.accessToken) {
    return problemResponse(
      502,
      'UPSTREAM_UNAVAILABLE',
      'Bad Gateway',
      'Respuesta inválida del servidor de autenticación.',
    );
  }

  const secure = isSecureRequest(request.url, request.headers.get('x-forwarded-proto'));
  const response = NextResponse.json(
    { authenticated: true, expiresIn: tokenData.expiresIn },
    { status: 200 },
  );
  response.cookies.set(
    SESSION_COOKIE_NAME,
    tokenData.accessToken,
    buildSessionCookieOptions(tokenData.expiresIn, secure),
  );
  return response;
}

