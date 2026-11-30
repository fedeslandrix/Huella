import { Inject, Injectable } from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';
import { DATA_SOURCE } from '../db/database.constants.js';
import { DeviceEntity } from './entities/device.entity.js';
import { PairingWindowEntity } from './entities/pairing-window.entity.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class DevicesRepository {
  private readonly repo: Repository<DeviceEntity>;
  private readonly pairingWindowRepo: Repository<PairingWindowEntity>;

  constructor(@Inject(DATA_SOURCE) dataSource: DataSource) {
    this.repo = dataSource.getRepository(DeviceEntity);
    this.pairingWindowRepo = dataSource.getRepository(PairingWindowEntity);
  }

  findAll(): Promise<DeviceEntity[]> {
    return this.repo.find();
  }

  findByUser(userId: string): Promise<DeviceEntity[]> {
    return this.repo.find({ where: { userId } });
  }

  async findByDeviceId(deviceId: string): Promise<DeviceEntity | null> {
    if (!UUID_REGEX.test(deviceId)) return null;
    return this.repo.findOne({ where: { deviceId } });
  }

  async findByPetId(petId: string): Promise<DeviceEntity | null> {
    if (!UUID_REGEX.test(petId)) return null;
    return this.repo.findOne({ where: { petId } });
  }

  async linkToPet(
    deviceId: string,
    userId: string,
    petId: string,
    name?: string | null,
  ): Promise<DeviceEntity> {
    const existing = await this.repo.findOne({ where: { deviceId } });
    if (existing) {
      existing.userId = userId;
      existing.petId = petId;
      if (name !== undefined) existing.name = name;
      return this.repo.save(existing);
    }

    const device = this.repo.create({
      deviceId,
      userId,
      petId,
      name: name ?? null,
    });
    return this.repo.save(device);
  }

  async unlinkFromPet(petId: string): Promise<void> {
    if (!UUID_REGEX.test(petId)) return;
    await this.repo.update({ petId }, { petId: null });
  }

  async savePairingWindow(
    userId: string,
    startedAt: Date,
    expiresAt: Date,
  ): Promise<void> {
    const record = this.pairingWindowRepo.create({
      userId,
      startedAt,
      expiresAt,
    });
    await this.pairingWindowRepo.save(record);
  }

  findPairingWindow(userId: string): Promise<PairingWindowEntity | null> {
    return this.pairingWindowRepo.findOne({ where: { userId } });
  }

  async clearPairingWindow(userId: string): Promise<void> {
    await this.pairingWindowRepo.delete({ userId });
  }
}
