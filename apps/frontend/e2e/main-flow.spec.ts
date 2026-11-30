import { expect, test } from '@playwright/test';

/**
 * Prueba E2E principal recomendada en la sección 9.1 de la especificación:
 * login -> crear/seleccionar mascota -> vincular dispositivo -> comprobar mapa
 * -> comprobar lista y detalle de recorridos + estadísticas (variante Grupo 5).
 *
 * Para ejecutarla contra el backend NestJS y el simulador de la cátedra:
 *   E2E_LIVE=true E2E_EMAIL=... E2E_PASSWORD=... npm run test:e2e
 *
 * Sin E2E_LIVE, corre una verificación autocontenida simulando las respuestas del BFF.
 */
test.describe('Flujo principal del portal de mascotas', () => {
  test('flujo completo con BFF simulado: login, CRUD mascota, pairing, mapa e historial', async ({
    page,
    context,
  }) => {
    let petLinked = false;
    const createdPet = {
      id: 'pet_e2e_1',
      name: 'Luna',
      species: 'dog',
      breed: 'Labrador',
      birthDate: '2021-03-14',
      deviceId: null as string | null,
      createdAt: '2026-11-20T15:00:00Z',
      updatedAt: '2026-11-20T15:00:00Z',
    };
    const pets: (typeof createdPet)[] = [];

    await page.route('**/api/auth/login', async (route) => {
      await context.addCookies([
        {
          name: 'huella_session',
          value: 'fake-e2e-jwt',
          url: 'http://localhost:3000',
          httpOnly: true,
          sameSite: 'Lax',
        },
      ]);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ authenticated: true, expiresIn: 3600 }),
      });
    });

    await page.route('**/api/bff/auth/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'usr_1',
          email: 'lucas@mail.com',
          name: 'Lucas',
        }),
      });
    });

    await page.route('**/api/bff/capabilities', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          apiVersion: '1',
          variants: ['history-routes'],
        }),
      });
    });

    await page.route('**/api/bff/pets?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: pets,
          meta: { page: 1, limit: 20, total: pets.length },
        }),
      });
    });

    await page.route('**/api/bff/pets', async (route) => {
      if (route.request().method() === 'POST') {
        pets.push(createdPet);
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify(createdPet),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: pets,
          meta: { page: 1, limit: 20, total: pets.length },
        }),
      });
    });

    await page.route('**/api/bff/pets/pet_e2e_1', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...createdPet,
          deviceId: petLinked ? 'dev_9f3a' : null,
        }),
      });
    });

    await page.route('**/api/bff/pairing*', async (route) => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          code: '482913',
          expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        }),
      });
    });

    await page.route('**/api/bff/devices', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              deviceId: 'dev_9f3a',
              name: 'Unidad 01',
              productId: 'ob.lora.unit',
              online: true,
              lastSeenAt: '2026-11-22T12:00:00Z',
              petId: petLinked ? 'pet_e2e_1' : null,
            },
          ],
        }),
      });
    });

    await page.route('**/api/bff/pets/pet_e2e_1/device', async (route) => {
      petLinked = true;
      createdPet.deviceId = 'dev_9f3a';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(createdPet),
      });
    });

    await page.route('**/api/bff/embed-token', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          token: 'fake-embed-token',
          expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        }),
      });
    });

    await page.route('**/api/bff/pets/pet_e2e_1/trips?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              id: 'trip_123',
              status: 'closed',
              startedAt: '2026-11-21T14:02:10Z',
              endedAt: '2026-11-21T14:48:55Z',
              durationS: 2805,
              distanceM: 3120,
              pointCount: 2,
              start: { lat: -38.0055, lon: -57.5426 },
              end: { lat: -38.0101, lon: -57.538 },
            },
          ],
          meta: { page: 1, limit: 20, total: 1 },
        }),
      });
    });

    await page.route('**/api/bff/pets/pet_e2e_1/trips/trip_123', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'trip_123',
          status: 'closed',
          startedAt: '2026-11-21T14:02:10Z',
          endedAt: '2026-11-21T14:48:55Z',
          durationS: 2805,
          distanceM: 3120,
          points: [
            { ts: '2026-11-21T14:02:10Z', lat: -38.0055, lon: -57.5426 },
            { ts: '2026-11-21T14:48:55Z', lat: -38.0101, lon: -57.538 },
          ],
        }),
      });
    });

    await page.route('**/api/bff/pets/pet_e2e_1/stats?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          group: 'day',
          timezone: 'America/Argentina/Buenos_Aires',
          data: [
            {
              periodStart: '2026-11-20',
              tripCount: 0,
              distanceM: 0,
              durationS: 0,
            },
            {
              periodStart: '2026-11-21',
              tripCount: 1,
              distanceM: 3120,
              durationS: 2805,
            },
          ],
        }),
      });
    });

    // 1. Login
    await page.goto('/login');
    await page.getByLabel('Correo electrónico').fill('lucas@mail.com');
    await page.getByLabel('Contraseña').fill('password123');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page).toHaveURL(/\/mascotas/);

    // 2. Crear mascota
    await page.getByRole('button', { name: 'Agregar mascota' }).first().click();
    await page.getByLabel('Nombre *').fill('Luna');
    await page.getByLabel('Raza (opcional)').fill('Labrador');
    await page.getByRole('button', { name: 'Crear mascota' }).click();
    await expect(page.getByText('Luna')).toBeVisible();

    // 3. Vincular collar
    await page.getByRole('button', { name: 'Vincular collar' }).first().click();
    await expect(page.getByTestId('pairing-code-value')).toHaveText('482913');
    await page.getByRole('button', { name: 'Vincular', exact: true }).click();
    await expect(page.getByText('Collar vinculado')).toBeVisible();

    // 4. Detalle de mascota -> Recorridos -> Detalle del recorrido -> Estadísticas
    await page.getByRole('link', { name: 'Detalle' }).click();
    await expect(page).toHaveURL(/\/mascotas\/pet_e2e_1/);
    await page.getByRole('link', { name: 'Recorridos' }).click();
    await expect(page.getByText('3,12 km')).toBeVisible();

    await page.getByText('Ver mapa').click();
    await expect(page.getByTestId('trip-map-canvas')).toBeVisible();

    await page.goto('/mascotas/pet_e2e_1/estadisticas');
    await expect(page.getByText('3,12 km').first()).toBeVisible();
    await expect(page.getByText('20/11/2026')).toBeVisible();
  });

  test('flujo contra backend real (solo si E2E_LIVE=true)', async ({ page }) => {
    test.skip(
      process.env.E2E_LIVE !== 'true',
      'Definí E2E_LIVE=true, E2E_EMAIL y E2E_PASSWORD para correr contra NestJS real.',
    );

    const email = process.env.E2E_EMAIL!;
    const password = process.env.E2E_PASSWORD!;

    await page.goto('/login');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña').fill(password);
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page).toHaveURL(/\/mascotas/);
    await expect(page.getByRole('heading', { name: 'Mis mascotas' })).toBeVisible();
  });
});

