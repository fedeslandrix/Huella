import { Inject, Injectable } from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';
import { DATA_SOURCE } from '../db/database.constants.js';
import type { UserResponse } from './dto/auth.dto.js';
import { UserEntity } from './entities/user.entity.js';

const normalizeEmail = (email: string) =>
  email.trim().normalize('NFC').toLowerCase();

function toUserResponse(entity: UserEntity): UserResponse {
  return {
    id: entity.id,
    email: entity.email,
    name: entity.name,
    ...(entity.phone !== null ? { phone: entity.phone } : {}),
  };
}

@Injectable()
export class UsersRepository {
  private readonly repo: Repository<UserEntity>;

  constructor(@Inject(DATA_SOURCE) dataSource: DataSource) {
    this.repo = dataSource.getRepository(UserEntity);
  }

  async findById(id: string): Promise<UserResponse | null> {
    const user = await this.repo.findOne({ where: { id } });
    return user ? toUserResponse(user) : null;
  }

  async findByEmail(email: string): Promise<UserResponse | null> {
    const user = await this.repo.findOne({
      where: { email: normalizeEmail(email) },
    });
    return user ? toUserResponse(user) : null;
  }

  /** Solo para verificación de login: devuelve el hash junto con el usuario. */
  async findCredentialsByEmail(
    email: string,
  ): Promise<{ user: UserResponse; passwordHash: string } | null> {
    const user = await this.repo.findOne({
      where: { email: normalizeEmail(email) },
    });
    if (!user) return null;
    return {
      user: toUserResponse(user),
      passwordHash: user.passwordHash,
    };
  }

  async create(data: {
    email: string;
    passwordHash: string;
    name: string;
    phone?: string | null;
  }): Promise<UserResponse> {
    const entity = this.repo.create({
      email: normalizeEmail(data.email),
      passwordHash: data.passwordHash,
      name: data.name.trim(),
      phone: data.phone?.trim() || null,
    });
    const saved = await this.repo.save(entity);
    return toUserResponse(saved);
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.repo.update({ id }, { passwordHash });
  }
}
