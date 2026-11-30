import { Inject, Injectable } from '@nestjs/common';
import { Between, type DataSource, LessThan, type Repository } from 'typeorm';
import { DATA_SOURCE } from '../db/database.constants.js';
import { LocationPointEntity } from './entities/location-point.entity.js';
import { RouteEntity } from './entities/route.entity.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class HistoryRepository {
  private readonly routesRepo: Repository<RouteEntity>;
  private readonly pointsRepo: Repository<LocationPointEntity>;

  constructor(@Inject(DATA_SOURCE) dataSource: DataSource) {
    this.routesRepo = dataSource.getRepository(RouteEntity);
    this.pointsRepo = dataSource.getRepository(LocationPointEntity);
  }

  findLastRouteByPet(petId: string): Promise<RouteEntity | null> {
    return this.routesRepo.findOne({
      where: { petId },
      order: { startedAt: 'DESC' },
    });
  }

  async closeExpiredOpenRoutes(petId: string, cutoff: Date): Promise<void> {
    const expired = await this.routesRepo.find({
      where: {
        petId,
        status: 'open',
        lastPointAt: LessThan(cutoff),
      },
    });

    for (const route of expired) {
      route.status = 'closed';
      route.endedAt = route.lastPointAt ?? route.startedAt;
    }

    if (expired.length > 0) {
      await this.routesRepo.save(expired);
    }
  }

  createRoute(data: Partial<RouteEntity>): Promise<RouteEntity> {
    const route = this.routesRepo.create(data);
    return this.routesRepo.save(route);
  }

  saveRoute(route: RouteEntity): Promise<RouteEntity> {
    return this.routesRepo.save(route);
  }

  /**
   * Inserta un punto GPS ignorando duplicados por UNIQUE(device_id, ts).
   * Devuelve `true` si se insertó, o `false` si ya existía.
   */
  async insertPointIgnoreDuplicate(
    data: Pick<
      LocationPointEntity,
      'routeId' | 'deviceId' | 'ts' | 'lat' | 'lon' | 'hdop' | 'fix' | 'batteryPct'
    >,
  ): Promise<boolean> {
    const result = await this.pointsRepo
      .createQueryBuilder()
      .insert()
      .into(LocationPointEntity)
      .values(data)
      .orIgnore()
      .returning('id')
      .execute();

    return Array.isArray(result.raw) && result.raw.length > 0;
  }

  findRoutesPaginated(
    petId: string,
    from: Date,
    to: Date,
    page: number,
    limit: number,
  ): Promise<[RouteEntity[], number]> {
    return this.routesRepo.findAndCount({
      where: {
        petId,
        startedAt: Between(from, to),
      },
      order: { startedAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
  }

  async findRouteById(
    petId: string,
    tripId: string,
  ): Promise<RouteEntity | null> {
    if (!UUID_REGEX.test(tripId)) return null;
    return this.routesRepo.findOne({ where: { id: tripId, petId } });
  }

  findPointsByRoute(routeId: string): Promise<LocationPointEntity[]> {
    return this.pointsRepo.find({
      where: { routeId },
      order: { ts: 'ASC' },
    });
  }

  findRoutesInRange(
    petId: string,
    from: Date,
    to: Date,
  ): Promise<RouteEntity[]> {
    return this.routesRepo.find({
      where: {
        petId,
        startedAt: Between(from, to),
      },
      order: { startedAt: 'ASC' },
    });
  }
}
