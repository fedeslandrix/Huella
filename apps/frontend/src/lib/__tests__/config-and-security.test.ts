import { describe, expect, it } from 'vitest';
import { buildBffUrl, normalizePath } from '../config';
import {
  buildSessionCookieOptions,
  isAllowedBffRoute,
  isPublicBffRoute,
  isValidCsrfOrigin,
} from '../bff-security';

describe('config helpers', () => {
  it('normaliza rutas relativas con barra inicial', () => {
    expect(normalizePath('pairing-codes')).toBe('/pairing-codes');
    expect(normalizePath('/pairingcodes')).toBe('/pairingcodes');
    expect(normalizePath('  ')).toBe('/');
  });

  it('arma URLs del BFF omitiendo parámetros vacíos o indefinidos', () => {
    expect(buildBffUrl('/pets', { page: 1, limit: 20, extra: undefined })).toBe(
      '/api/bff/pets?page=1&limit=20',
    );
    expect(buildBffUrl('capabilities')).toBe('/api/bff/capabilities');
    expect(
      buildBffUrl('/pets/pet_1/stats', {
        group: 'week',
        from: '2026-11-01',
        to: '',
        tz: 'America/Argentina/Buenos_Aires',
      }),
    ).toBe(
      '/api/bff/pets/pet_1/stats?group=week&from=2026-11-01&tz=America%2FArgentina%2FBuenos_Aires',
    );
  });
});

describe('BFF allowlist y seguridad', () => {
  it('permite las rutas del contrato común y la variante history-routes', () => {
    expect(isAllowedBffRoute('GET', ['auth', 'me'])).toBe(true);
    expect(isAllowedBffRoute('GET', ['capabilities'])).toBe(true);
    expect(isAllowedBffRoute('GET', ['pets'])).toBe(true);
    expect(isAllowedBffRoute('POST', ['pets'])).toBe(true);
    expect(isAllowedBffRoute('PATCH', ['pets', 'pet_1'])).toBe(true);
    expect(isAllowedBffRoute('DELETE', ['pets', 'pet_1'])).toBe(true);
    expect(isAllowedBffRoute('PUT', ['pets', 'pet_1', 'device'])).toBe(true);
    expect(isAllowedBffRoute('DELETE', ['pets', 'pet_1', 'device'])).toBe(true);
    expect(isAllowedBffRoute('POST', ['pairing-codes'])).toBe(true);
    expect(isAllowedBffRoute('POST', ['pairingcodes'])).toBe(true);
    expect(isAllowedBffRoute('GET', ['devices'])).toBe(true);
    expect(isAllowedBffRoute('POST', ['embed-token'])).toBe(true);
    expect(isAllowedBffRoute('GET', ['pets', 'pet_1', 'trips'])).toBe(true);
    expect(isAllowedBffRoute('GET', ['pets', 'pet_1', 'trips', 'trip_9'])).toBe(
      true,
    );
    expect(isAllowedBffRoute('GET', ['pets', 'pet_1', 'stats'])).toBe(true);
  });

  it('rechaza rutas arbitrarias, traversal y métodos no permitidos', () => {
    expect(isAllowedBffRoute('GET', ['admin', 'users'])).toBe(false);
    expect(isAllowedBffRoute('DELETE', ['devices'])).toBe(false);
    expect(isAllowedBffRoute('POST', ['capabilities'])).toBe(false);
    expect(isAllowedBffRoute('GET', ['pets', '..', 'secret'])).toBe(false);
    expect(isAllowedBffRoute('POST', ['pets', 'pet_1', 'trips'])).toBe(false);
    expect(isAllowedBffRoute('GET', [])).toBe(false);
  });

  it('identifica únicamente GET /capabilities como ruta pública del BFF', () => {
    expect(isPublicBffRoute('GET', ['capabilities'])).toBe(true);
    expect(isPublicBffRoute('GET', ['pets'])).toBe(false);
  });

  it('valida Origin en operaciones mutantes para mitigación CSRF', () => {
    expect(isValidCsrfOrigin('http://localhost:3000', 'http://localhost:3000')).toBe(
      true,
    );
    expect(isValidCsrfOrigin('https://evil.example', 'http://localhost:3000')).toBe(
      false,
    );
    expect(isValidCsrfOrigin('not-a-url', 'http://localhost:3000')).toBe(false);
    expect(isValidCsrfOrigin(null, 'http://localhost:3000')).toBe(true);
  });

  it('genera opciones de cookie httpOnly + SameSite=Lax', () => {
    expect(buildSessionCookieOptions(1800, true)).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: true,
      maxAge: 1800,
    });
  });
});

