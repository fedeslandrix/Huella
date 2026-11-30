import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/lib/config';
import { DELETE, GET, POST } from '../route';

const originalFetch = globalThis.fetch;
const originalMock = process.env.MOCK_MODE;
const originalPublicMock = process.env.NEXT_PUBLIC_MOCK_MODE;
const originalApiUrl = process.env.API_URL;

beforeEach(() => {
  process.env.MOCK_MODE = 'false';
  process.env.NEXT_PUBLIC_MOCK_MODE = 'false';
  process.env.API_URL = 'http://backend.test/api/v1';
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  process.env.MOCK_MODE = originalMock;
  process.env.NEXT_PUBLIC_MOCK_MODE = originalPublicMock;
  process.env.API_URL = originalApiUrl;
  vi.restoreAllMocks();
});

function makeRequest(
  path: string,
  options: {
    method?: string;
    cookie?: string;
    origin?: string;
    body?: string;
  } = {},
) {
  const headers = new Headers();
  if (options.cookie) {
    headers.set('cookie', `${SESSION_COOKIE_NAME}=${options.cookie}`);
  }
  if (options.origin) {
    headers.set('origin', options.origin);
  }
  if (options.body) {
    headers.set('content-type', 'application/json');
  }
  return new NextRequest(`http://localhost:3000/api/bff/${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body,
  });
}

describe('BFF route handler (/api/bff/[...path])', () => {
  it('limpia la cookie de sesión cuando el backend responde 401', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 401,
          code: 'UNAUTHORIZED',
          detail: 'Token inválido',
        }),
        {
          status: 401,
          headers: { 'content-type': 'application/problem+json' },
        },
      ),
    );

    const res = await GET(makeRequest('pets', { cookie: 'expired-jwt' }), {
      params: { path: ['pets'] },
    });

    expect(res.status).toBe(401);
    const setCookie = res.headers.get('set-cookie') || '';
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain('Max-Age=0');
  });

  it('NO limpia la cookie de sesión ante 500 o caída de red del backend', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 500,
          code: 'INTERNAL_ERROR',
          detail: 'Error temporal',
        }),
        {
          status: 500,
          headers: { 'content-type': 'application/problem+json' },
        },
      ),
    );

    const res500 = await GET(makeRequest('pets', { cookie: 'valid-jwt' }), {
      params: { path: ['pets'] },
    });
    expect(res500.status).toBe(500);
    expect(res500.headers.get('set-cookie')).toBeNull();

    globalThis.fetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));

    const resNet = await GET(makeRequest('pets', { cookie: 'valid-jwt' }), {
      params: { path: ['pets'] },
    });
    expect(resNet.status).toBe(503);
    expect(resNet.headers.get('set-cookie')).toBeNull();
    const body = await resNet.json();
    expect(body.code).toBe('UPSTREAM_UNAVAILABLE');
  });

  it('propaga 204 No Content correctamente al desvincular o eliminar', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));

    const res = await DELETE(
      makeRequest('pets/pet_1/device', {
        method: 'DELETE',
        cookie: 'valid-jwt',
        origin: 'http://localhost:3000',
      }),
      { params: { path: ['pets', 'pet_1', 'device'] } },
    );

    expect(res.status).toBe(204);
  });

  it('rechaza rutas fuera de la allowlist y orígenes CSRF inválidos', async () => {
    const resRoute = await GET(
      makeRequest('admin/secret', { cookie: 'valid-jwt' }),
      { params: { path: ['admin', 'secret'] } },
    );
    expect(resRoute.status).toBe(403);

    const resCsrf = await POST(
      makeRequest('pets', {
        method: 'POST',
        cookie: 'valid-jwt',
        origin: 'https://evil.example',
        body: JSON.stringify({ name: 'Luna', species: 'dog' }),
      }),
      { params: { path: ['pets'] } },
    );
    expect(resCsrf.status).toBe(403);
  });

  it('permite GET /capabilities sin cookie y exige cookie en /pets', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ apiVersion: '1', variants: ['history-routes'] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const resCap = await GET(makeRequest('capabilities'), {
      params: { path: ['capabilities'] },
    });
    expect(resCap.status).toBe(200);

    const resPets = await GET(makeRequest('pets'), {
      params: { path: ['pets'] },
    });
    expect(resPets.status).toBe(401);
  });
});

