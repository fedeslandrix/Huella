import { describe, expect, it } from 'vitest';
import { handleMockAuth, handleMockBff } from '../mock-store';

describe('mock-store para modo demo sin backend', () => {
  it('permite login y registro devolviendo AuthToken', () => {
    const loginRes = handleMockAuth('login', {
      email: 'lucas@mail.com',
      password: 'password123',
    });
    expect(loginRes.status).toBe(200);
    expect((loginRes.body as { accessToken?: string }).accessToken).toBeTruthy();

    const regRes = handleMockAuth('register', {
      name: 'Ana',
      email: 'ana@mail.com',
      password: 'password123',
    });
    expect(regRes.status).toBe(201);
  });

  it('expone capabilities con history-routes y lista mascotas iniciales', () => {
    const caps = handleMockBff('GET', ['capabilities'], new URLSearchParams(), undefined);
    expect(caps.status).toBe(200);
    expect((caps.body as { variants: string[] }).variants).toContain('history-routes');

    const pets = handleMockBff('GET', ['pets'], new URLSearchParams('page=1&limit=20'), undefined);
    expect(pets.status).toBe(200);
    expect((pets.body as { data: unknown[] }).data.length).toBeGreaterThanOrEqual(2);
  });

  it('genera código de emparejamiento y devuelve recorridos y estadísticas', () => {
    const pairing = handleMockBff('POST', ['pairing-codes'], new URLSearchParams(), undefined);
    expect(pairing.status).toBe(201);
    expect((pairing.body as { code: string }).code).toMatch(/^\d{6}$/);

    const trips = handleMockBff(
      'GET',
      ['pets', 'pet_1', 'trips'],
      new URLSearchParams('page=1&limit=20'),
      undefined,
    );
    expect(trips.status).toBe(200);
    expect((trips.body as { data: unknown[] }).data.length).toBeGreaterThan(0);

    const stats = handleMockBff(
      'GET',
      ['pets', 'pet_1', 'stats'],
      new URLSearchParams('group=day&from=2026-11-18&to=2026-11-23'),
      undefined,
    );
    expect(stats.status).toBe(200);
    expect((stats.body as { data: unknown[] }).data.length).toBe(6);
  });
});

