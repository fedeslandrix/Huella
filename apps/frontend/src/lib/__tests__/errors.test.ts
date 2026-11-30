import { describe, expect, it } from 'vitest';
import {
  ApiError,
  extractFieldErrors,
  parseProblemResponse,
  translateError,
} from '../errors';

describe('manejo y traducción de errores RFC 9457', () => {
  it('parsea application/problem+json con errors[]', () => {
    const err = parseProblemResponse(400, {
      type: 'about:blank',
      title: 'Bad Request',
      status: 400,
      detail: 'Datos inválidos',
      code: 'VALIDATION_ERROR',
      errors: [{ field: 'email', message: 'Formato inválido' }],
    });

    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
    expect(err.code).toBe('VALIDATION_ERROR');
    expect(extractFieldErrors(err)).toEqual({ email: 'Formato inválido' });
  });

  it('traduce códigos conocidos del contrato a mensajes en español', () => {
    expect(
      translateError(new ApiError({ status: 404, code: 'PET_NOT_FOUND' })),
    ).toContain('mascota');
    expect(
      translateError(new ApiError({ status: 404, code: 'TRIP_NOT_FOUND' })),
    ).toContain('recorrido');
    expect(
      translateError(
        new ApiError({ status: 409, code: 'DEVICE_ALREADY_LINKED' }),
      ),
    ).toContain('otra mascota');
    expect(
      translateError(
        new ApiError({ status: 409, code: 'PET_ALREADY_HAS_DEVICE' }),
      ),
    ).toContain('ya tiene un collar');
    expect(
      translateError(new ApiError({ status: 409, code: 'NO_LINKED_DEVICES' })),
    ).toContain('ningún collar vinculado');
  });

  it('no filtra detalles internos ante códigos desconocidos o 5xx', () => {
    const internal = new ApiError({
      status: 500,
      code: 'INTERNAL_STACK_TRACE',
      detail: 'SQL syntax error at line 42',
    });
    const translated = translateError(internal);
    expect(translated).not.toContain('SQL');
    expect(translated).toContain('no está disponible');
  });

  it('traduce fallas de red de forma amigable', () => {
    const netErr = new ApiError({ status: 0, isNetworkError: true });
    expect(translateError(netErr)).toContain('conectar con el servidor');
  });
});

