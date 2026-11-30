import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/errors';
import {
  authFetch,
  bffFetch,
  registerUnauthorizedHandler,
} from '../http';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  registerUnauthorizedHandler(null);
  vi.restoreAllMocks();
});

describe('cliente HTTP (bffFetch / authFetch)', () => {
  it('devuelve undefined cuando el servidor responde 204 No Content', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));

    const result = await bffFetch<void>('/pets/pet_1', { method: 'DELETE' });
    expect(result).toBeUndefined();
  });

  it('invoca unauthorizedHandler ante 401 en bffFetch y lanza ApiError', async () => {
    const onUnauthorized = vi.fn();
    registerUnauthorizedHandler(onUnauthorized);

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Token expirado',
          code: 'UNAUTHORIZED',
        }),
        {
          status: 401,
          headers: { 'content-type': 'application/problem+json' },
        },
      ),
    );

    await expect(bffFetch('/pets')).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('NO invoca unauthorizedHandler ante 401 en authFetch (/api/auth/login)', async () => {
    const onUnauthorized = vi.fn();
    registerUnauthorizedHandler(onUnauthorized);

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          type: 'about:blank',
          title: 'Unauthorized',
          status: 401,
          detail: 'Credenciales inválidas',
          code: 'INVALID_CREDENTIALS',
        }),
        {
          status: 401,
          headers: { 'content-type': 'application/problem+json' },
        },
      ),
    );

    await expect(
      authFetch('/api/auth/login', { email: 'a@b.com', password: 'wrong' }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
    });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('NO invoca unauthorizedHandler ante 503 ni ante error de red', async () => {
    const onUnauthorized = vi.fn();
    registerUnauthorizedHandler(onUnauthorized);

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 503,
          code: 'UPSTREAM_UNAVAILABLE',
          detail: 'Backend caído',
        }),
        {
          status: 503,
          headers: { 'content-type': 'application/problem+json' },
        },
      ),
    );

    await expect(bffFetch('/pets')).rejects.toMatchObject({
      status: 503,
      code: 'UPSTREAM_UNAVAILABLE',
    });

    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    try {
      await bffFetch('/pets');
      expect.unreachable('Debería haber lanzado ApiError');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).isNetworkError).toBe(true);
      expect((err as ApiError).status).toBe(0);
    }

    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('propaga AbortError sin envolverlo como error de red', async () => {
    const abortErr = new DOMException('The operation was aborted.', 'AbortError');
    globalThis.fetch = vi.fn().mockRejectedValue(abortErr);

    await expect(bffFetch('/pets')).rejects.toBe(abortErr);
  });
});

