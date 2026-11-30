import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import type { DevicesService } from '../devices/devices.service.js';
import type { PetsService } from '../pets/pets.service.js';
import type { RouteEntity } from './entities/route.entity.js';
import type { HistoryRepository } from './history.repository.js';
import { HistoryService } from './history.service.js';

describe('HistoryService', () => {
  let service: HistoryService;
  let historyRepository: {
    findLastRouteByPet: jest.Mock<(...args: any[]) => any>;
    closeExpiredOpenRoutes: jest.Mock<(...args: any[]) => any>;
    createRoute: jest.Mock<(...args: any[]) => any>;
    saveRoute: jest.Mock<(...args: any[]) => any>;
    insertPointIgnoreDuplicate: jest.Mock<(...args: any[]) => any>;
    findRoutesInRange: jest.Mock<(...args: any[]) => any>;
  };
  let petsService: {
    findOne: jest.Mock<(...args: any[]) => any>;
  };
  let devicesService: {
    findPetIdByDeviceId: jest.Mock<(...args: any[]) => any>;
  };

  beforeEach(() => {
    historyRepository = {
      findLastRouteByPet: jest.fn(),
      closeExpiredOpenRoutes: jest.fn(),
      createRoute: jest.fn(),
      saveRoute: jest.fn(),
      insertPointIgnoreDuplicate: jest.fn(),
      findRoutesInRange: jest.fn(),
    };
    petsService = {
      findOne: jest.fn(),
    };
    devicesService = {
      findPetIdByDeviceId: jest.fn(),
    };

    service = new HistoryService(
      historyRepository as unknown as HistoryRepository,
      petsService as unknown as PetsService,
      devicesService as unknown as DevicesService,
    );
  });

  it('abre un nuevo recorrido al primer punto y acumula distancia Haversine en el segundo', async () => {
    devicesService.findPetIdByDeviceId.mockResolvedValue('pet-1');

    const openRoute: Partial<RouteEntity> = {
      id: 'trip-1',
      petId: 'pet-1',
      deviceId: 'dev-1',
      status: 'open',
      startedAt: new Date('2026-11-29T10:00:00Z'),
      endedAt: null,
      lastPointAt: new Date('2026-11-29T10:00:00Z'),
      distanceM: 0,
      durationS: 0,
      pointCount: 0,
      startLat: -38.0055,
      startLon: -57.5426,
      endLat: -38.0055,
      endLon: -57.5426,
    };

    historyRepository.findLastRouteByPet
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(openRoute);
    historyRepository.createRoute.mockResolvedValue(openRoute);
    historyRepository.insertPointIgnoreDuplicate.mockResolvedValue(true);
    historyRepository.saveRoute.mockImplementation(async (r: any) => r);

    // Punto 1
    await service.recordLocation({
      deviceId: 'dev-1',
      ts: new Date('2026-11-29T10:00:00Z'),
      lat: -38.0055,
      lon: -57.5426,
      fix: '3d',
    });
    expect(openRoute.pointCount).toBe(1);
    expect(openRoute.distanceM).toBe(0);

    // Punto 2 (30 s después, ~100 m desplazado)
    await service.recordLocation({
      deviceId: 'dev-1',
      ts: new Date('2026-11-29T10:00:30Z'),
      lat: -38.0064,
      lon: -57.5426,
      fix: '3d',
    });
    expect(openRoute.pointCount).toBe(2);
    expect(openRoute.durationS).toBe(30);
    expect(openRoute.distanceM).toBeGreaterThan(95);
    expect(openRoute.distanceM).toBeLessThan(105);
  });

  it('cierra el recorrido anterior y abre uno nuevo si superó el timeout de inactividad', async () => {
    devicesService.findPetIdByDeviceId.mockResolvedValue('pet-1');

    const oldRoute: Partial<RouteEntity> = {
      id: 'trip-old',
      petId: 'pet-1',
      status: 'open',
      startedAt: new Date('2026-11-29T09:00:00Z'),
      lastPointAt: new Date('2026-11-29T09:05:00Z'),
      endedAt: null,
      distanceM: 500,
      durationS: 300,
      pointCount: 10,
      endLat: -38.0055,
      endLon: -57.5426,
    };
    const newRoute: Partial<RouteEntity> = {
      id: 'trip-new',
      petId: 'pet-1',
      status: 'open',
      startedAt: new Date('2026-11-29T10:00:00Z'),
      lastPointAt: new Date('2026-11-29T10:00:00Z'),
      endedAt: null,
      distanceM: 0,
      durationS: 0,
      pointCount: 0,
      startLat: -38.01,
      startLon: -57.54,
      endLat: -38.01,
      endLon: -57.54,
    };

    historyRepository.findLastRouteByPet.mockResolvedValue(oldRoute);
    historyRepository.createRoute.mockResolvedValue(newRoute);
    historyRepository.insertPointIgnoreDuplicate.mockResolvedValue(true);
    historyRepository.saveRoute.mockImplementation(async (r: any) => r);

    await service.recordLocation({
      deviceId: 'dev-1',
      ts: new Date('2026-11-29T10:00:00Z'),
      lat: -38.01,
      lon: -57.54,
      fix: '3d',
    });

    expect(oldRoute.status).toBe('closed');
    expect(oldRoute.endedAt).toEqual(new Date('2026-11-29T09:05:00Z'));
    expect(historyRepository.createRoute).toHaveBeenCalledTimes(1);
    expect(newRoute.pointCount).toBe(1);
  });

  it('cierra el recorrido por estacionariedad si permanece dentro del radio mínimo y reabre al volver a moverse', async () => {
    devicesService.findPetIdByDeviceId.mockResolvedValue('pet-1');

    const openRoute: Partial<RouteEntity> = {
      id: 'trip-1',
      petId: 'pet-1',
      status: 'open',
      startedAt: new Date('2026-11-29T10:00:00Z'),
      lastPointAt: new Date('2026-11-29T10:02:00Z'),
      endedAt: null,
      distanceM: 250,
      durationS: 120,
      pointCount: 5,
      endLat: -38.0055,
      endLon: -57.5426,
    };

    const nextRoute: Partial<RouteEntity> = {
      id: 'trip-2',
      petId: 'pet-1',
      status: 'open',
      startedAt: new Date('2026-11-29T10:10:00Z'),
      lastPointAt: new Date('2026-11-29T10:10:00Z'),
      endedAt: null,
      distanceM: 0,
      durationS: 0,
      pointCount: 0,
      startLat: -38.0065,
      startLon: -57.5426,
      endLat: -38.0065,
      endLon: -57.5426,
    };

    historyRepository.findLastRouteByPet.mockResolvedValue(openRoute);
    historyRepository.createRoute.mockResolvedValue(nextRoute);
    historyRepository.insertPointIgnoreDuplicate.mockResolvedValue(true);
    historyRepository.saveRoute.mockImplementation(async (r: any) => r);

    // 1) 60 s después, solo ~3 m de drift GPS (< 15 m): no guarda punto ni actualiza lastPointAt
    await service.recordLocation({
      deviceId: 'dev-1',
      ts: new Date('2026-11-29T10:03:00Z'),
      lat: -38.00553,
      lon: -57.5426,
      fix: '3d',
    });
    expect(openRoute.status).toBe('open');
    expect(openRoute.pointCount).toBe(5);
    expect(openRoute.lastPointAt).toEqual(new Date('2026-11-29T10:02:00Z'));
    expect(historyRepository.insertPointIgnoreDuplicate).not.toHaveBeenCalled();

    // 2) 6 min después (> 300 s), sigue en el mismo lugar (~3 m): cierra el recorrido y NO abre uno nuevo
    await service.recordLocation({
      deviceId: 'dev-1',
      ts: new Date('2026-11-29T10:08:00Z'),
      lat: -38.00552,
      lon: -57.5426,
      fix: '3d',
    });
    expect(openRoute.status).toBe('closed');
    expect(openRoute.endedAt).toEqual(new Date('2026-11-29T10:02:00Z'));
    expect(historyRepository.createRoute).not.toHaveBeenCalled();

    // 3) 1 min después sigue quieto en el lugar cerrado (~2 m): sigue sin abrir un recorrido vacío
    await service.recordLocation({
      deviceId: 'dev-1',
      ts: new Date('2026-11-29T10:09:00Z'),
      lat: -38.00551,
      lon: -57.5426,
      fix: '3d',
    });
    expect(historyRepository.createRoute).not.toHaveBeenCalled();

    // 4) Ahora sí se desplaza ~110 m (>= 15 m): abre un nuevo recorrido
    await service.recordLocation({
      deviceId: 'dev-1',
      ts: new Date('2026-11-29T10:10:00Z'),
      lat: -38.0065,
      lon: -57.5426,
      fix: '3d',
    });
    expect(historyRepository.createRoute).toHaveBeenCalledTimes(1);
    expect(nextRoute.pointCount).toBe(1);
  });

  it('no acumula distancia si el punto es duplicado', async () => {
    devicesService.findPetIdByDeviceId.mockResolvedValue('pet-1');
    const openRoute: Partial<RouteEntity> = {
      id: 'trip-1',
      petId: 'pet-1',
      status: 'open',
      startedAt: new Date('2026-11-29T10:00:00Z'),
      lastPointAt: new Date('2026-11-29T10:00:00Z'),
      distanceM: 100,
      durationS: 10,
      pointCount: 2,
      endLat: -38.0055,
      endLon: -57.5426,
    };
    historyRepository.findLastRouteByPet.mockResolvedValue(openRoute);
    historyRepository.insertPointIgnoreDuplicate.mockResolvedValue(false);

    await service.recordLocation({
      deviceId: 'dev-1',
      ts: new Date('2026-11-29T10:00:00Z'),
      lat: -38.0065,
      lon: -57.5426,
      fix: '3d',
    });

    expect(historyRepository.insertPointIgnoreDuplicate).toHaveBeenCalledTimes(1);
    expect(openRoute.pointCount).toBe(2);
    expect(historyRepository.saveRoute).not.toHaveBeenCalled();
  });

  it('calcula stats diarios rellenando con ceros y rechaza group inválido (400)', async () => {
    petsService.findOne.mockResolvedValue({ id: 'pet-1' });
    historyRepository.closeExpiredOpenRoutes.mockResolvedValue(undefined);
    historyRepository.findRoutesInRange.mockResolvedValue([
      {
        startedAt: new Date('2026-11-28T15:00:00Z'), // 12:00 en Buenos Aires
        distanceM: 1200.4,
        durationS: 600,
      },
    ]);

    const stats = await service.getStats('usr-1', 'pet-1', {
      group: 'day',
      from: '2026-11-27',
      to: '2026-11-29',
      tz: 'America/Argentina/Buenos_Aires',
    });

    expect(stats.group).toBe('day');
    expect(stats.data).toEqual([
      { periodStart: '2026-11-27', tripCount: 0, distanceM: 0, durationS: 0 },
      { periodStart: '2026-11-28', tripCount: 1, distanceM: 1200, durationS: 600 },
      { periodStart: '2026-11-29', tripCount: 0, distanceM: 0, durationS: 0 },
    ]);

    await expect(
      service.getStats('usr-1', 'pet-1', { group: 'month' }),
    ).rejects.toThrow(BadRequestException);
  });
});
