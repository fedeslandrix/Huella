import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { OvenbirdService } from '@ovenbird/node/nest';
import type { DevicesRepository } from './devices.repository.js';
import { DevicesService } from './devices.service.js';

describe('DevicesService', () => {
  let service: DevicesService;
  let ovenbird: {
    pairing: { createCode: jest.Mock<(...args: any[]) => any> };
    devices: { list: jest.Mock<(...args: any[]) => any> };
    embed: { createToken: jest.Mock<(...args: any[]) => any> };
  };
  let devicesRepository: {
    findAll: jest.Mock<(...args: any[]) => any>;
    findByUser: jest.Mock<(...args: any[]) => any>;
    savePairingWindow: jest.Mock<(...args: any[]) => any>;
    findPairingWindow: jest.Mock<(...args: any[]) => any>;
  };

  beforeEach(() => {
    ovenbird = {
      pairing: { createCode: jest.fn() },
      devices: { list: jest.fn() },
      embed: { createToken: jest.fn() },
    };
    devicesRepository = {
      findAll: jest.fn(),
      findByUser: jest.fn(),
      savePairingWindow: jest.fn(),
      findPairingWindow: jest.fn(),
    };

    service = new DevicesService(
      ovenbird as unknown as OvenbirdService,
      devicesRepository as unknown as DevicesRepository,
    );
  });

  it('guarda la ventana de emparejamiento en PostgreSQL y muestra collares libres dentro de ella', async () => {
    const now = new Date();
    const future = new Date(now.getTime() + 10 * 60_000);
    ovenbird.pairing.createCode.mockResolvedValue({
      code: '482913',
      expiresAt: future,
    });
    devicesRepository.savePairingWindow.mockResolvedValue(undefined);

    const pairing = await service.createPairingCode('usr-1', {
      label: 'Collar Luna',
    });
    expect(pairing.code).toBe('482913');
    expect(devicesRepository.savePairingWindow).toHaveBeenCalledWith(
      'usr-1',
      expect.any(Date),
      future,
    );

    ovenbird.devices.list.mockResolvedValue({
      items: [
        {
          deviceId: 'dev-nuevo',
          name: 'OB-1234',
          uid: 'UID1',
          productId: 'ob.lora.unit',
          online: true,
          lastSeenAt: now,
          createdAt: now,
        },
        {
          deviceId: 'dev-ajeno',
          name: 'OB-9999',
          uid: 'UID2',
          productId: 'ob.lora.unit',
          online: true,
          lastSeenAt: now,
          createdAt: now,
        },
      ],
    });
    devicesRepository.findAll.mockResolvedValue([
      { deviceId: 'dev-ajeno', userId: 'usr-2', petId: 'pet-2' },
    ]);
    devicesRepository.findPairingWindow.mockResolvedValue({
      userId: 'usr-1',
      startedAt: new Date(now.getTime() - 5_000),
      expiresAt: future,
    });

    const list = await service.listDevices('usr-1', { page: 1, limit: 20 });

    expect(list.data).toHaveLength(1);
    expect(list.data[0].deviceId).toBe('dev-nuevo');
    expect(list.data[0].petId).toBeNull();
  });

  it('oculta collares libres si el usuario no tiene ventana de emparejamiento activa', async () => {
    ovenbird.devices.list.mockResolvedValue({
      items: [
        {
          deviceId: 'dev-libre',
          name: 'OB-1234',
          uid: 'UID1',
          productId: 'ob.lora.unit',
          online: true,
          lastSeenAt: null,
          createdAt: new Date(),
        },
      ],
    });
    devicesRepository.findAll.mockResolvedValue([]);
    devicesRepository.findPairingWindow.mockResolvedValue(null);

    const list = await service.listDevices('usr-sin-codigo', {});

    expect(list.data).toHaveLength(0);
  });

  it('lanza 409 NO_LINKED_DEVICES al pedir embed-token sin collares vinculados', async () => {
    devicesRepository.findByUser.mockResolvedValue([
      { deviceId: 'dev-1', userId: 'usr-1', petId: null },
    ]);

    await expect(service.createEmbedToken('usr-1')).rejects.toThrow(
      ConflictException,
    );
  });

  it('lanza 403 ForbiddenException si se pide embed-token para un deviceId ajeno', async () => {
    devicesRepository.findByUser.mockResolvedValue([
      { deviceId: 'dev-1', userId: 'usr-1', petId: 'pet-1' },
    ]);

    await expect(
      service.createEmbedToken('usr-1', { deviceIds: ['dev-otro'] }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('emite embed-token con los deviceIds vinculados del usuario', async () => {
    const expiresAt = new Date('2026-11-29T12:00:00.000Z');
    devicesRepository.findByUser.mockResolvedValue([
      { deviceId: 'dev-1', userId: 'usr-1', petId: 'pet-1' },
    ]);
    ovenbird.embed.createToken.mockResolvedValue({
      token: 'embed-jwt-xyz',
      expiresAt,
    });

    const res = await service.createEmbedToken('usr-1', { ttlS: 300 });

    expect(ovenbird.embed.createToken).toHaveBeenCalledWith({
      deviceIds: ['dev-1'],
      ttlS: 300,
    });
    expect(res).toEqual({
      token: 'embed-jwt-xyz',
      expiresAt: expiresAt.toISOString(),
    });
  });
});
