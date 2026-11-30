import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ConflictException, NotFoundException } from '@nestjs/common';
import type { OvenbirdService } from '@ovenbird/node/nest';
import type { DevicesRepository } from '../devices/devices.repository.js';
import type { PetEntity } from './entities/pet.entity.js';
import type { PetsRepository } from './pets.repository.js';
import { PetsService } from './pets.service.js';

function makePet(overrides: Partial<PetEntity> = {}): PetEntity {
  const now = new Date('2026-11-28T12:00:00.000Z');
  return {
    id: '11111111-1111-1111-1111-111111111111',
    userId: 'usr-1',
    name: 'Luna',
    species: 'dog',
    breed: 'Labrador',
    birthDate: '2021-03-14',
    photoUrl: null,
    createdAt: now,
    updatedAt: now,
    user: undefined as any,
    device: null,
    routes: [],
    ...overrides,
  };
}

describe('PetsService', () => {
  let service: PetsService;
  let petsRepository: {
    findByUser: jest.Mock<(...args: any[]) => any>;
    findOneByUser: jest.Mock<(...args: any[]) => any>;
    create: jest.Mock<(...args: any[]) => any>;
    save: jest.Mock<(...args: any[]) => any>;
    delete: jest.Mock<(...args: any[]) => any>;
  };
  let devicesRepository: {
    findByDeviceId: jest.Mock<(...args: any[]) => any>;
    linkToPet: jest.Mock<(...args: any[]) => any>;
    unlinkFromPet: jest.Mock<(...args: any[]) => any>;
    clearPairingWindow: jest.Mock<(...args: any[]) => any>;
  };
  let ovenbird: {
    devices: { get: jest.Mock<(...args: any[]) => any> };
  };

  beforeEach(() => {
    petsRepository = {
      findByUser: jest.fn(),
      findOneByUser: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      delete: jest.fn(),
    };
    devicesRepository = {
      findByDeviceId: jest.fn(),
      linkToPet: jest.fn(),
      unlinkFromPet: jest.fn(),
      clearPairingWindow: jest.fn(),
    };
    ovenbird = {
      devices: { get: jest.fn() },
    };

    service = new PetsService(
      petsRepository as unknown as PetsRepository,
      devicesRepository as unknown as DevicesRepository,
      ovenbird as unknown as OvenbirdService,
    );
  });

  it('lista mascotas paginadas del usuario con deviceId null cuando no tiene collar', async () => {
    petsRepository.findByUser.mockResolvedValue([[makePet()], 1]);

    const res = await service.list('usr-1', { page: 1, limit: 20 });

    expect(res.meta).toEqual({ page: 1, limit: 20, total: 1 });
    expect(res.data[0].deviceId).toBeNull();
    expect(res.data[0].name).toBe('Luna');
  });

  it('lanza 404 NotFoundException al pedir una mascota inexistente o de otro usuario', async () => {
    petsRepository.findOneByUser.mockResolvedValue(null);

    await expect(service.findOne('usr-2', 'pet-ajena')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('vincula un dispositivo libre verificado en Ovenbird', async () => {
    const pet = makePet();
    petsRepository.findOneByUser.mockResolvedValue(pet);
    devicesRepository.findByDeviceId.mockResolvedValue(null);
    ovenbird.devices.get.mockResolvedValue({
      deviceId: 'dev-1',
      name: 'Collar G5',
      uid: 'SIM001',
    });
    devicesRepository.linkToPet.mockResolvedValue({
      deviceId: 'dev-1',
      userId: 'usr-1',
      petId: pet.id,
      name: 'Collar G5',
    });

    const res = await service.linkDevice('usr-1', pet.id, {
      deviceId: 'dev-1',
    });

    expect(ovenbird.devices.get).toHaveBeenCalledWith('dev-1');
    expect(devicesRepository.linkToPet).toHaveBeenCalledWith(
      'dev-1',
      'usr-1',
      pet.id,
      'Collar G5',
    );
    expect(devicesRepository.clearPairingWindow).toHaveBeenCalledWith('usr-1');
    expect(res.deviceId).toBe('dev-1');
  });

  it('es idempotente si la mascota ya tiene ese mismo dispositivo vinculado', async () => {
    const pet = makePet({ device: { deviceId: 'dev-1' } as any });
    petsRepository.findOneByUser.mockResolvedValue(pet);

    const res = await service.linkDevice('usr-1', pet.id, {
      deviceId: 'dev-1',
    });

    expect(res.deviceId).toBe('dev-1');
    expect(ovenbird.devices.get).not.toHaveBeenCalled();
  });

  it('lanza 409 PET_ALREADY_HAS_DEVICE si la mascota ya tiene otro collar distinto', async () => {
    const pet = makePet({ device: { deviceId: 'dev-1' } as any });
    petsRepository.findOneByUser.mockResolvedValue(pet);

    await expect(
      service.linkDevice('usr-1', pet.id, { deviceId: 'dev-2' }),
    ).rejects.toThrow(ConflictException);
  });

  it('lanza 409 DEVICE_ALREADY_LINKED si el collar ya pertenece a otra mascota', async () => {
    const pet = makePet();
    petsRepository.findOneByUser.mockResolvedValue(pet);
    devicesRepository.findByDeviceId.mockResolvedValue({
      deviceId: 'dev-1',
      userId: 'usr-1',
      petId: 'otra-mascota-id',
    });

    await expect(
      service.linkDevice('usr-1', pet.id, { deviceId: 'dev-1' }),
    ).rejects.toThrow(ConflictException);
  });

  it('desvincula el dispositivo de una mascota del usuario', async () => {
    const pet = makePet();
    petsRepository.findOneByUser.mockResolvedValue(pet);
    devicesRepository.unlinkFromPet.mockResolvedValue(undefined);

    await service.unlinkDevice('usr-1', pet.id);

    expect(devicesRepository.unlinkFromPet).toHaveBeenCalledWith(pet.id);
  });
});
