import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import {
  BadRequestException,
  type INestApplication,
  Module,
  ValidationPipe,
} from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { NestFactory } from '@nestjs/core';
import { OvenbirdService } from '@ovenbird/node/nest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppController } from '../src/app.controller.js';
import { AuthController } from '../src/auth/auth.controller.js';
import { AuthService } from '../src/auth/auth.service.js';
import { JwtAuth } from '../src/auth/jwt-auth.provider.js';
import { UsersRepository } from '../src/auth/users.repository.js';
import { ProblemDetailsFilter } from '../src/common/filters/problem-details.filter.js';
import { DevicesController } from '../src/devices/devices.controller.js';
import { DevicesRepository } from '../src/devices/devices.repository.js';
import { DevicesService } from '../src/devices/devices.service.js';
import { HistoryController } from '../src/history/history.controller.js';
import { HistoryRepository } from '../src/history/history.repository.js';
import { HistoryService } from '../src/history/history.service.js';
import { PetsController } from '../src/pets/pets.controller.js';
import { PetsRepository } from '../src/pets/pets.repository.js';
import { PetsService } from '../src/pets/pets.service.js';

/** Repositorios en memoria para correr el E2E sin depender de PostgreSQL ni Ovenbird. */
function createInMemoryRepos() {
  const users = new Map<
    string,
    { id: string; email: string; name: string; phone?: string | null; passwordHash: string }
  >();
  const pets = new Map<string, any>();
  const devices = new Map<string, any>();
  const pairingWindows = new Map<
    string,
    { userId: string; startedAt: Date; expiresAt: Date }
  >();

  const usersRepo = {
    findById: async (id: string) => {
      const u = users.get(id);
      return u ? { id: u.id, email: u.email, name: u.name } : null;
    },
    findByEmail: async (email: string) => {
      const norm = email.trim().toLowerCase();
      const u = [...users.values()].find((x) => x.email === norm);
      return u ? { id: u.id, email: u.email, name: u.name } : null;
    },
    findCredentialsByEmail: async (email: string) => {
      const norm = email.trim().toLowerCase();
      const u = [...users.values()].find((x) => x.email === norm);
      return u
        ? { user: { id: u.id, email: u.email, name: u.name }, passwordHash: u.passwordHash }
        : null;
    },
    create: async (data: any) => {
      const u = { id: randomUUID(), ...data, email: data.email.trim().toLowerCase() };
      users.set(u.id, u);
      return { id: u.id, email: u.email, name: u.name };
    },
    updatePasswordHash: async (id: string, hash: string) => {
      const u = users.get(id);
      if (u) u.passwordHash = hash;
    },
  };

  const petsRepo = {
    findByUser: async (userId: string, page: number, limit: number) => {
      const list = [...pets.values()]
        .filter((p) => p.userId === userId)
        .map((p) => ({
          ...p,
          device: [...devices.values()].find((d) => d.petId === p.id) ?? null,
        }));
      return [list.slice((page - 1) * limit, page * limit), list.length] as const;
    },
    findOneByUser: async (userId: string, petId: string) => {
      const p = pets.get(petId);
      if (!p || p.userId !== userId) return null;
      return {
        ...p,
        device: [...devices.values()].find((d) => d.petId === p.id) ?? null,
      };
    },
    create: async (data: any) => {
      const now = new Date();
      const pet = { id: randomUUID(), ...data, createdAt: now, updatedAt: now, device: null };
      pets.set(pet.id, pet);
      return pet;
    },
    save: async (pet: any) => {
      pet.updatedAt = new Date();
      pets.set(pet.id, pet);
      return pet;
    },
    delete: async (userId: string, petId: string) => {
      const p = pets.get(petId);
      if (!p || p.userId !== userId) return false;
      pets.delete(petId);
      for (const d of devices.values()) {
        if (d.petId === petId) d.petId = null;
      }
      return true;
    },
  };

  const devicesRepo = {
    findAll: async () => [...devices.values()],
    findByUser: async (userId: string) =>
      [...devices.values()].filter((d) => d.userId === userId),
    findByDeviceId: async (deviceId: string) => devices.get(deviceId) ?? null,
    findByPetId: async (petId: string) =>
      [...devices.values()].find((d) => d.petId === petId) ?? null,
    linkToPet: async (deviceId: string, userId: string, petId: string, name?: string | null) => {
      const dev = { deviceId, userId, petId, name: name ?? null };
      devices.set(deviceId, dev);
      return dev;
    },
    unlinkFromPet: async (petId: string) => {
      for (const d of devices.values()) {
        if (d.petId === petId) d.petId = null;
      }
    },
    savePairingWindow: async (userId: string, startedAt: Date, expiresAt: Date) => {
      pairingWindows.set(userId, { userId, startedAt, expiresAt });
    },
    findPairingWindow: async (userId: string) => pairingWindows.get(userId) ?? null,
    clearPairingWindow: async (userId: string) => {
      pairingWindows.delete(userId);
    },
  };

  const historyRepo = {
    closeExpiredOpenRoutes: async () => undefined,
    findRoutesPaginated: async () => [[], 0] as const,
    findRouteById: async () => null,
    findPointsByRoute: async () => [],
    findRoutesInRange: async () => [],
  };

  const mockDeviceId = '5d8ad070-5587-49b8-8160-21de9e9b9ab3';
  const ovenbirdMock = {
    pairing: {
      createCode: jest.fn(async () => ({
        code: '482913',
        expiresAt: new Date(Date.now() + 10 * 60_000),
      })),
    },
    devices: {
      list: jest.fn(async () => ({
        items: [
          {
            deviceId: mockDeviceId,
            name: 'OB-5501',
            uid: 'SIM001',
            productId: 'ob.lora.unit',
            online: true,
            lastSeenAt: new Date(),
            createdAt: new Date(),
          },
        ],
      })),
      get: jest.fn(async (id: string) => ({
        deviceId: id,
        name: 'OB-5501',
        uid: 'SIM001',
      })),
    },
    embed: {
      createToken: jest.fn(async () => ({
        token: 'embed-jwt-demo',
        expiresAt: new Date(Date.now() + 15 * 60_000),
      })),
    },
  };

  return { usersRepo, petsRepo, devicesRepo, historyRepo, ovenbirdMock, mockDeviceId };
}

describe('Huella API (E2E con supertest)', () => {
  let app: INestApplication;
  let mockDeviceId: string;

  beforeAll(async () => {
    const mocks = createInMemoryRepos();
    mockDeviceId = mocks.mockDeviceId;

    @Module({
      imports: [
        AuthenticationModule.forRootAsync({
          useFactory: () => ({
            accessToken: {
              key: 'e2e-test-secret-key-at-least-32-bytes!!',
              issuer: 'huella-api',
              audience: 'huella-web',
              ttl: '1h',
            },
            refreshToken: false,
          }),
        }),
      ],
      controllers: [
        AppController,
        AuthController,
        PetsController,
        DevicesController,
        HistoryController,
      ],
      providers: [
        AuthService,
        JwtAuth,
        PetsService,
        DevicesService,
        HistoryService,
        { provide: UsersRepository, useValue: mocks.usersRepo },
        { provide: PetsRepository, useValue: mocks.petsRepo },
        { provide: DevicesRepository, useValue: mocks.devicesRepo },
        { provide: HistoryRepository, useValue: mocks.historyRepo },
        { provide: OvenbirdService, useValue: mocks.ovenbirdMock },
      ],
    })
    class E2eTestModule {}

    app = await NestFactory.create(E2eTestModule, { logger: false });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: false,
        transform: true,
        exceptionFactory: (validationErrors) =>
          new BadRequestException({
            code: 'VALIDATION_ERROR',
            message: 'Datos inválidos',
            errors: validationErrors.map((err) => ({
              field: err.property,
              message:
                Object.values(err.constraints ?? {})[0] ?? 'Valor inválido',
            })),
          }),
      }),
    );
    app.useGlobalFilters(new ProblemDetailsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/capabilities devuelve versión y variante history-routes', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/capabilities')
      .expect(200);

    expect(res.body).toEqual({
      apiVersion: '1',
      variants: ['history-routes'],
    });
  });

  it('GET /api/v1/auth/me sin token responde 401 en formato RFC 9457', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .expect(401);

    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body.status).toBe(401);
    expect(res.body.code).toBeTruthy();
  });

  it('POST /api/v1/auth/register con datos inválidos devuelve 400 VALIDATION_ERROR + errors[]', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'no-es-email', password: '123', name: '' })
      .expect(400);

    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.errors)).toBe(true);
    expect(res.body.errors.length).toBeGreaterThanOrEqual(2);
  });

  it('Flujo completo: register → me → CRUD pets → pairing → link → embed-token → trips/stats', async () => {
    const server = app.getHttpServer();

    // 1. Register
    const reg = await request(server)
      .post('/api/v1/auth/register')
      .send({ email: 'e2e@mail.com', password: 'Password123', name: 'Fede' })
      .expect(201);
    const token = reg.body.accessToken as string;
    expect(token).toBeTruthy();

    // 2. GET /auth/me con Bearer real
    const me = await request(server)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(me.body.email).toBe('e2e@mail.com');

    // 3. Crear mascota
    const createdPet = await request(server)
      .post('/api/v1/pets')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Luna', species: 'dog', breed: 'Labrador' })
      .expect(201);
    const petId = createdPet.body.id as string;
    expect(createdPet.body.deviceId).toBeNull();

    // 4. Mascota inexistente -> 404 PET_NOT_FOUND
    const missing = await request(server)
      .get('/api/v1/pets/pet-inexistente')
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
    expect(missing.body.code).toBe('PET_NOT_FOUND');

    // 5. Embed token sin collares -> 409 NO_LINKED_DEVICES
    const noDevices = await request(server)
      .post('/api/v1/embed-token')
      .set('Authorization', `Bearer ${token}`)
      .expect(409);
    expect(noDevices.body.code).toBe('NO_LINKED_DEVICES');

    // 6. Pairing code + listar dispositivos + vincular collar
    const pairing = await request(server)
      .post('/api/v1/pairing-codes')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
    expect(pairing.body.code).toBe('482913');

    const devs = await request(server)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(devs.body.data).toHaveLength(1);
    expect(devs.body.data[0].deviceId).toBe(mockDeviceId);

    const linked = await request(server)
      .put(`/api/v1/pets/${petId}/device`)
      .set('Authorization', `Bearer ${token}`)
      .send({ deviceId: mockDeviceId })
      .expect(200);
    expect(linked.body.deviceId).toBe(mockDeviceId);

    // 7. Embed token con collar vinculado -> 200
    const embed = await request(server)
      .post('/api/v1/embed-token')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(embed.body.token).toBe('embed-jwt-demo');

    // 8. Variante 5: /trips y /stats
    const trips = await request(server)
      .get(`/api/v1/pets/${petId}/trips`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(trips.body.data).toEqual([]);

    const stats = await request(server)
      .get(`/api/v1/pets/${petId}/stats?group=day&from=2026-11-27&to=2026-11-29`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(stats.body.data).toHaveLength(3);

    // 9. Desvincular y eliminar mascota -> 204
    await request(server)
      .delete(`/api/v1/pets/${petId}/device`)
      .set('Authorization', `Bearer ${token}`)
      .expect(204);

    await request(server)
      .delete(`/api/v1/pets/${petId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(204);
  });
});
