import { authFetch, bffFetch } from './http';
import { isApiErrorStatus } from '@/lib/errors';
import type {
  AuthSessionResponse,
  CapabilitiesResponse,
  User,
} from '@/lib/types';
import type { LoginFormValues, RegisterFormValues } from '@/validations/auth.schema';

export function loginRequest(values: LoginFormValues): Promise<AuthSessionResponse> {
  return authFetch<AuthSessionResponse>('/api/auth/login', {
    email: values.email.trim(),
    password: values.password,
  });
}

export function registerRequest(values: RegisterFormValues): Promise<AuthSessionResponse> {
  return authFetch<AuthSessionResponse>('/api/auth/register', {
    name: values.name.trim(),
    email: values.email.trim(),
    password: values.password,
  });
}

export function logoutRequest(): Promise<AuthSessionResponse> {
  return authFetch<AuthSessionResponse>('/api/auth/logout');
}

export function fetchCurrentUser(): Promise<User> {
  return bffFetch<User>('/auth/me');
}

/**
 * Regla de la especificación (sección 4.3):
 * - Si responde 404, operar en modo base (variants = []).
 * - Si falla por red o 5xx, propagar el error para mostrar aviso y permitir reintentar.
 */
export async function fetchCapabilities(): Promise<CapabilitiesResponse> {
  try {
    const data = await bffFetch<CapabilitiesResponse>('/capabilities');
    return {
      apiVersion: data?.apiVersion || '1',
      variants: Array.isArray(data?.variants) ? data.variants : [],
    };
  } catch (error) {
    if (isApiErrorStatus(error, 404)) {
      return { apiVersion: '1', variants: [] };
    }
    throw error;
  }
}

