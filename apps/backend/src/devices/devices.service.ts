import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { OvenbirdService } from '@ovenbird/node/nest';
import type {
  PaginatedResponse,
  PaginationQueryDto,
} from '../common/dto/pagination.dto.js';
import { DevicesRepository } from './devices.repository.js';
import type {
  CreateEmbedTokenDto,
  CreatePairingCodeDto,
  DeviceResponse,
  EmbedTokenResponse,
  PairingCodeResponse,
} from './dto/device.dto.js';

@Injectable()
export class DevicesService {
  constructor(
    private readonly ovenbird: OvenbirdService,
    private readonly devicesRepository: DevicesRepository,
  ) {}

  async createPairingCode(
    userId: string,
    dto?: CreatePairingCodeDto,
  ): Promise<PairingCodeResponse> {
    const result = await this.ovenbird.pairing.createCode(
      dto?.label ? { label: dto.label } : undefined,
    );

    // Pequeño margen de 5 s por diferencias de reloj entre servidores
    await this.devicesRepository.savePairingWindow(
      userId,
      new Date(Date.now() - 5_000),
      result.expiresAt,
    );

    return {
      code: result.code,
      expiresAt: result.expiresAt.toISOString(),
    };
  }

  async listDevices(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponse<DeviceResponse>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [{ items: obDevices }, localDevices, window] = await Promise.all([
      this.ovenbird.devices.list({ limit: 100 }),
      this.devicesRepository.findAll(),
      this.devicesRepository.findPairingWindow(userId),
    ]);

    const localById = new Map(localDevices.map((d) => [d.deviceId, d]));
    const hasActiveWindow =
      window !== null && window.expiresAt.getTime() > Date.now();

    const visible: DeviceResponse[] = [];

    for (const obDev of obDevices) {
      const local = localById.get(obDev.deviceId);
      const isOwnedByUser = local?.userId === userId;
      const isFreeInWindow =
        !local?.userId &&
        !local?.petId &&
        hasActiveWindow &&
        obDev.createdAt.getTime() >= window.startedAt.getTime();

      if (!isOwnedByUser && !isFreeInWindow) continue;

      visible.push({
        deviceId: obDev.deviceId,
        name: obDev.name || obDev.uid,
        productId: obDev.productId,
        online: obDev.online,
        lastSeenAt: obDev.lastSeenAt ? obDev.lastSeenAt.toISOString() : null,
        petId: local?.petId ?? null,
      });
    }

    const start = (page - 1) * limit;
    return {
      data: visible.slice(start, start + limit),
      meta: { page, limit, total: visible.length },
    };
  }

  async findPetIdByDeviceId(deviceId: string): Promise<string | null> {
    const device = await this.devicesRepository.findByDeviceId(deviceId);
    return device?.petId ?? null;
  }

  async createEmbedToken(
    userId: string,
    dto?: CreateEmbedTokenDto,
  ): Promise<EmbedTokenResponse> {
    const userDevices = await this.devicesRepository.findByUser(userId);
    const linked = userDevices.filter((d) => d.petId !== null);

    if (linked.length === 0) {
      throw new ConflictException({
        code: 'NO_LINKED_DEVICES',
        message: 'No tenés dispositivos vinculados para mostrar en el mapa.',
      });
    }

    const linkedIds = new Set(linked.map((d) => d.deviceId));
    let targetIds = [...linkedIds];

    if (dto?.petId) {
      const deviceForPet = linked.find((d) => d.petId === dto.petId);
      if (!deviceForPet) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'La mascota no tiene un dispositivo vinculado a tu cuenta.',
        });
      }
      targetIds = [deviceForPet.deviceId];
    } else if (dto?.deviceIds && dto.deviceIds.length > 0) {
      const allOwned = dto.deviceIds.every((id) => linkedIds.has(id));
      if (!allOwned) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Alguno de los dispositivos solicitados no pertenece a tu cuenta.',
        });
      }
      targetIds = dto.deviceIds;
    }

    const result = await this.ovenbird.embed.createToken({
      deviceIds: targetIds.slice(0, 50),
      ...(dto?.ttlS ? { ttlS: dto.ttlS } : {}),
    });

    return {
      token: result.token,
      expiresAt: result.expiresAt.toISOString(),
    };
  }
}
