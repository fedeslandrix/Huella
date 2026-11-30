import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OvenbirdService } from '@ovenbird/node/nest';
import type {
  PaginatedResponse,
  PaginationQueryDto,
} from '../common/dto/pagination.dto.js';
import { DevicesRepository } from '../devices/devices.repository.js';
import type {
  CreatePetDto,
  LinkDeviceDto,
  PetResponse,
  UpdatePetDto,
} from './dto/pet.dto.js';
import type { PetEntity } from './entities/pet.entity.js';
import { PetsRepository } from './pets.repository.js';

function toPetResponse(pet: PetEntity): PetResponse {
  return {
    id: pet.id,
    name: pet.name,
    species: pet.species,
    breed: pet.breed,
    birthDate: pet.birthDate,
    photoUrl: pet.photoUrl,
    deviceId: pet.device?.deviceId ?? null,
    createdAt: pet.createdAt.toISOString(),
    updatedAt: pet.updatedAt.toISOString(),
  };
}

@Injectable()
export class PetsService {
  constructor(
    private readonly petsRepository: PetsRepository,
    private readonly devicesRepository: DevicesRepository,
    private readonly ovenbird: OvenbirdService,
  ) {}

  async list(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponse<PetResponse>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [pets, total] = await this.petsRepository.findByUser(
      userId,
      page,
      limit,
    );

    return {
      data: pets.map(toPetResponse),
      meta: { page, limit, total },
    };
  }

  async create(userId: string, dto: CreatePetDto): Promise<PetResponse> {
    const pet = await this.petsRepository.create({
      userId,
      name: dto.name.trim(),
      species: dto.species.trim(),
      breed: dto.breed?.trim() || null,
      birthDate: dto.birthDate ?? null,
      photoUrl: dto.photoUrl?.trim() || null,
    });

    return toPetResponse(pet);
  }

  async findOne(userId: string, petId: string): Promise<PetResponse> {
    const pet = await this.petsRepository.findOneByUser(userId, petId);
    if (!pet) {
      throw new NotFoundException({
        code: 'PET_NOT_FOUND',
        message: 'La mascota no existe.',
      });
    }

    return toPetResponse(pet);
  }

  async update(
    userId: string,
    petId: string,
    dto: UpdatePetDto,
  ): Promise<PetResponse> {
    const pet = await this.petsRepository.findOneByUser(userId, petId);
    if (!pet) {
      throw new NotFoundException({
        code: 'PET_NOT_FOUND',
        message: 'La mascota no existe.',
      });
    }

    if (dto.name !== undefined) pet.name = dto.name.trim();
    if (dto.species !== undefined) pet.species = dto.species.trim();
    if (dto.breed !== undefined) pet.breed = dto.breed?.trim() || null;
    if (dto.birthDate !== undefined) pet.birthDate = dto.birthDate ?? null;
    if (dto.photoUrl !== undefined) pet.photoUrl = dto.photoUrl?.trim() || null;

    const updated = await this.petsRepository.save(pet);
    return toPetResponse(updated);
  }

  async remove(userId: string, petId: string): Promise<void> {
    const deleted = await this.petsRepository.delete(userId, petId);
    if (!deleted) {
      throw new NotFoundException({
        code: 'PET_NOT_FOUND',
        message: 'La mascota no existe.',
      });
    }
  }

  async linkDevice(
    userId: string,
    petId: string,
    dto: LinkDeviceDto,
  ): Promise<PetResponse> {
    const pet = await this.petsRepository.findOneByUser(userId, petId);
    if (!pet) {
      throw new NotFoundException({
        code: 'PET_NOT_FOUND',
        message: 'La mascota no existe.',
      });
    }

    // Idempotente: si ya tiene ese mismo dispositivo, devuelve 200 Pet
    if (pet.device?.deviceId === dto.deviceId) {
      return toPetResponse(pet);
    }

    if (pet.device && pet.device.deviceId !== dto.deviceId) {
      throw new ConflictException({
        code: 'PET_ALREADY_HAS_DEVICE',
        message: 'La mascota ya tiene otro dispositivo vinculado.',
      });
    }

    const existingDevice = await this.devicesRepository.findByDeviceId(
      dto.deviceId,
    );
    if (existingDevice?.petId && existingDevice.petId !== petId) {
      throw new ConflictException({
        code: 'DEVICE_ALREADY_LINKED',
        message: 'El dispositivo ya está vinculado a otra mascota.',
      });
    }
    if (existingDevice?.userId && existingDevice.userId !== userId) {
      throw new ConflictException({
        code: 'DEVICE_ALREADY_LINKED',
        message: 'El dispositivo pertenece a otro usuario.',
      });
    }

    // Verifica que el dispositivo exista realmente en Ovenbird (404 si no existe)
    const obDevice = await this.ovenbird.devices.get(dto.deviceId);

    const linked = await this.devicesRepository.linkToPet(
      obDevice.deviceId,
      userId,
      petId,
      obDevice.name || obDevice.uid,
    );

    // Cerrar la ventana de emparejamiento del usuario apenas vincula su dispositivo
    await this.devicesRepository.clearPairingWindow(userId);

    pet.device = linked;
    return toPetResponse(pet);
  }

  async unlinkDevice(userId: string, petId: string): Promise<void> {
    const pet = await this.petsRepository.findOneByUser(userId, petId);
    if (!pet) {
      throw new NotFoundException({
        code: 'PET_NOT_FOUND',
        message: 'La mascota no existe.',
      });
    }

    await this.devicesRepository.unlinkFromPet(petId);
  }
}
