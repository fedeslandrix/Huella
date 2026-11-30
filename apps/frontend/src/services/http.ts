import { buildBffUrl } from '@/lib/config';
import { ApiError, parseProblemResponse } from '@/lib/errors';

type UnauthorizedHandler = () => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;

export function registerUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  unauthorizedHandler = handler;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
  /** Si es true, un 401 no dispara redirección automática (ej. en /login). */
  skipUnauthorizedRedirect?: boolean;
}

async function executeFetch<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal, skipUnauthorizedRedirect = false } = options;

  const headers: Record<string, string> = {
    Accept: 'application/json, application/problem+json',
  };

  let serializedBody: string | undefined;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    serializedBody = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: serializedBody,
      credentials: 'same-origin',
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiError({
      status: 0,
      code: 'UPSTREAM_UNAVAILABLE',
      isNetworkError: true,
    });
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') || '';
  const isJson =
    contentType.includes('application/json') ||
    contentType.includes('application/problem+json');

  let parsedBody: unknown = null;
  if (isJson) {
    try {
      parsedBody = await response.json();
    } catch {
      parsedBody = null;
    }
  }

  if (!response.ok) {
    const apiError = parseProblemResponse(response.status, parsedBody);
    if (response.status === 401 && !skipUnauthorizedRedirect && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw apiError;
  }

  return parsedBody as T;
}

/**
 * Llamadas a endpoints del backend a través del BFF de Next.js (/api/bff/*).
 */
export function bffFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const url = buildBffUrl(path, options.query);
  return executeFetch<T>(url, options);
}

/**
 * Llamadas a endpoints locales de autenticación de Next.js (/api/auth/*).
 */
export function authFetch<T>(
  endpoint: '/api/auth/login' | '/api/auth/register' | '/api/auth/logout',
  body?: unknown,
): Promise<T> {
  return executeFetch<T>(endpoint, {
    method: 'POST',
    body,
    skipUnauthorizedRedirect: true,
  });
}
