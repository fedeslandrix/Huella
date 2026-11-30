import type { ProblemDetail, ProblemFieldError } from './types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail: string;
  readonly fieldErrors: ProblemFieldError[];
  readonly isNetworkError: boolean;

  constructor(params: {
    status: number;
    code?: string;
    detail?: string;
    fieldErrors?: ProblemFieldError[];
    isNetworkError?: boolean;
  }) {
    const detail = params.detail || 'Ocurrió un error al comunicarse con el servidor.';
    super(detail);
    this.name = 'ApiError';
    this.status = params.status;
    this.code = params.code || 'UNKNOWN_ERROR';
    this.detail = detail;
    this.fieldErrors = params.fieldErrors || [];
    this.isNetworkError = Boolean(params.isNetworkError);
  }
}

const KNOWN_ERROR_MESSAGES: Record<string, string> = {
  VALIDATION_ERROR: 'Revisá los datos ingresados e intentá nuevamente.',
  UNAUTHORIZED: 'Tu sesión venció o no es válida. Iniciá sesión nuevamente.',
  INVALID_CREDENTIALS: 'El correo electrónico o la contraseña son incorrectos.',
  EMAIL_TAKEN: 'Ya existe una cuenta registrada con ese correo electrónico.',
  EMAIL_ALREADY_EXISTS: 'Ya existe una cuenta registrada con ese correo electrónico.',
  PET_NOT_FOUND: 'La mascota solicitada no existe o ya no está disponible.',
  TRIP_NOT_FOUND: 'El recorrido solicitado no existe o ya no está disponible.',
  DEVICE_NOT_FOUND: 'El dispositivo seleccionado no existe o ya no está disponible.',
  DEVICE_ALREADY_LINKED:
    'Este collar ya está vinculado a otra mascota. Desvinculalo primero o elegí otro dispositivo.',
  PET_ALREADY_HAS_DEVICE:
    'Esta mascota ya tiene un collar vinculado. Desvinculá el actual antes de asociar uno nuevo.',
  NO_LINKED_DEVICES: 'Todavía no tenés ningún collar vinculado para mostrar en el mapa.',
  INVALID_RANGE: 'El rango de fechas seleccionado no es válido.',
  INVALID_GROUP: 'La agrupación solicitada no es válida (usá Día o Semana).',
  FORBIDDEN_ORIGIN: 'Solicitud bloqueada por origen no permitido.',
  BFF_ROUTE_NOT_ALLOWED: 'La operación solicitada no está habilitada.',
  UPSTREAM_UNAVAILABLE:
    'No se pudo conectar con el servidor. Verificá tu conexión e intentá nuevamente.',
};

export function parseProblemResponse(
  status: number,
  body: unknown,
): ApiError {
  if (body && typeof body === 'object') {
    const problem = body as Partial<ProblemDetail>;
    return new ApiError({
      status: typeof problem.status === 'number' ? problem.status : status,
      code: typeof problem.code === 'string' ? problem.code : undefined,
      detail:
        typeof problem.detail === 'string'
          ? problem.detail
          : typeof problem.title === 'string'
            ? problem.title
            : undefined,
      fieldErrors: Array.isArray(problem.errors) ? problem.errors : [],
    });
  }

  return new ApiError({ status });
}

export function translateError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.isNetworkError) {
      return 'No se pudo conectar con el servidor. Verificá tu conexión e intentá nuevamente.';
    }

    if (error.code && KNOWN_ERROR_MESSAGES[error.code]) {
      return KNOWN_ERROR_MESSAGES[error.code];
    }

    if (error.status === 401) {
      return KNOWN_ERROR_MESSAGES.UNAUTHORIZED;
    }

    if (error.status === 404) {
      return 'El recurso solicitado no existe o ya no está disponible.';
    }

    if (error.status === 409) {
      return 'Se produjo un conflicto con el estado actual del recurso.';
    }

    if (error.status >= 500) {
      return 'El servicio no está disponible temporalmente. Intentá nuevamente en unos instantes.';
    }

    return 'No se pudo completar la operación. Intentá nuevamente.';
  }

  return 'Ocurrió un error inesperado. Intentá nuevamente.';
}

export function extractFieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || error.fieldErrors.length === 0) {
    return {};
  }

  const mapped: Record<string, string> = {};
  for (const item of error.fieldErrors) {
    if (item.field && item.message && !mapped[item.field]) {
      mapped[item.field] = item.message;
    }
  }
  return mapped;
}

export function isApiErrorCode(error: unknown, code: string): boolean {
  return error instanceof ApiError && error.code === code;
}

export function isApiErrorStatus(error: unknown, status: number): boolean {
  return error instanceof ApiError && error.status === status;
}

