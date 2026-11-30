import { Inject, Injectable } from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';
import { DATA_SOURCE } from '../db/database.constants.js';
import { PetEntity } from './entities/pet.entity.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class PetsRepository {
  private readonly repo: Repository<PetEntity>;

  constructor(@Inject(DATA_SOURCE) dataSource: DataSource) {
    this.repo = dataSource.getRepository(PetEntity);
  }

  findByUser(
    userId: string,
    page: number,
    limit: number,
  ): Promise<[PetEntity[], number]> {
    return this.repo.findAndCount({
      where: { userId },
      relations: { device: true },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
  }

  async findOneByUser(
    userId: string,
    petId: string,
  ): Promise<PetEntity | null> {
    if (!UUID_REGEX.test(petId)) return null;

    return this.repo.findOne({
      where: { id: petId, userId },
      relations: { device: true },
    });
  }

  async create(
    data: Pick<
      PetEntity,
      'userId' | 'name' | 'species' | 'breed' | 'birthDate' | 'photoUrl'
    >,
  ): Promise<PetEntity> {
    const pet = this.repo.create(data);
    return this.repo.save(pet);
  }

  async save(pet: PetEntity): Promise<PetEntity> {
    return this.repo.save(pet);
  }

  async delete(userId: string, petId: string): Promise<boolean> {
    if (!UUID_REGEX.test(petId)) return false;

    const result = await this.repo.delete({ id: petId, userId });
    return (result.affected ?? 0) > 0;
  }
}
