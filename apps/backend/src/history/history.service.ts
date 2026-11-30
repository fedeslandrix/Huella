import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PaginatedResponse } from '../common/dto/pagination.dto.js';
import { DevicesService } from '../devices/devices.service.js';
import { PetsService } from '../pets/pets.service.js';
import type {
  ListTripsQueryDto,
  StatsGroup,
  TripDetailResponse,
  TripStatItem,
  TripStatsQueryDto,
  TripStatsResponse,
  TripSummaryResponse,
} from './dto/history.dto.js';
import type { RouteEntity } from './entities/route.entity.js';
import { HistoryRepository } from './history.repository.js';

const DEFAULT_TIMEZONE = 'America/Argentina/Buenos_Aires';
const DEFAULT_TRIPS_DAYS = 30;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface IncomingLocationPoint {
  deviceId: string;
  ts: Date;
  lat: number;
  lon: number;
  hdop?: number | null;
  fix?: string | null;
  batteryPct?: number | null;
}

/** Distancia en metros entre dos coordenadas (fórmula de Haversine). */
function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getIdleTimeoutMs(): number {
  const seconds = Number(process.env.TRIP_IDLE_TIMEOUT_S ?? 300);
  return (Number.isFinite(seconds) && seconds > 0 ? seconds : 300) * 1000;
}

function getMinMoveMeters(): number {
  const raw = process.env.TRIP_MIN_MOVE_M;
  if (raw === undefined || raw.trim() === '') return 15;
  const meters = Number(raw);
  return Number.isFinite(meters) && meters >= 0 ? meters : 15;
}

function formatDateInTimeZone(date: Date, timeZone: string): string {
  // 'en-CA' devuelve YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function parseDateOnlyUtc(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Devuelve el lunes (YYYY-MM-DD) de la semana que contiene a `dateStr`. */
function startOfMonday(dateStr: string): string {
  const date = parseDateOnlyUtc(dateStr);
  const day = date.getUTCDay(); // 0=dom, 1=lun
  const diff = day === 0 ? -6 : 1 - day;
  date.setUTCDate(date.getUTCDate() + diff);
  return toUtcDateKey(date);
}

function toTripSummary(route: RouteEntity): TripSummaryResponse {
  return {
    id: route.id,
    status: route.status,
    startedAt: route.startedAt.toISOString(),
    endedAt: route.status === 'closed' && route.endedAt ? route.endedAt.toISOString() : null,
    durationS: route.durationS,
    distanceM: Math.round(route.distanceM),
    pointCount: route.pointCount,
    start:
      route.startLat !== null && route.startLon !== null
        ? { lat: route.startLat, lon: route.startLon }
        : null,
    end:
      route.endLat !== null && route.endLon !== null
        ? { lat: route.endLat, lon: route.endLon }
        : null,
  };
}

@Injectable()
export class HistoryService {
  constructor(
    private readonly historyRepository: HistoryRepository,
    private readonly petsService: PetsService,
    private readonly devicesService: DevicesService,
  ) {}

  /**
   * Procesa un punto GPS recibido desde Ovenbird SSE:
   * resuelve la mascota, abre/continúa el recorrido según inactividad,
   * guarda el punto (sin duplicados) y acumula distancia y duración.
   */
  async recordLocation(input: IncomingLocationPoint): Promise<void> {
    if (input.fix === 'none') return;

    const petId = await this.devicesService.findPetIdByDeviceId(input.deviceId);
    if (!petId) return;

    const idleTimeoutMs = getIdleTimeoutMs();
    const minMoveM = getMinMoveMeters();

    const lastRoute = await this.historyRepository.findLastRouteByPet(petId);
    let route = lastRoute?.status === 'open' ? lastRoute : null;

    if (route) {
      const lastTs = route.lastPointAt ?? route.startedAt;
      const elapsedMs = input.ts.getTime() - lastTs.getTime();

      // Descartar puntos viejos fuera de orden
      if (elapsedMs < 0) return;

      const movedM =
        route.pointCount > 0 && route.endLat !== null && route.endLon !== null
          ? haversineMeters(route.endLat, route.endLon, input.lat, input.lon)
          : Number.POSITIVE_INFINITY;

      if (elapsedMs > idleTimeoutMs) {
        // Cierra por inactividad (sin reportes o sin salir del radio mínimo durante TRIP_IDLE_TIMEOUT_S)
        route.status = 'closed';
        route.endedAt = lastTs;
        await this.historyRepository.saveRoute(route);
        route = null;

        // Si sigue estacionado en el mismo lugar donde cerró, no abrir todavía un nuevo recorrido
        if (minMoveM > 0 && movedM < minMoveM) {
          return;
        }
      } else if (minMoveM > 0 && movedM < minMoveM) {
        // Sigue dentro del radio mínimo antes de vencer el timeout:
        // no sumar ruido GPS ni reiniciar lastPointAt
        return;
      }
    } else if (lastRoute) {
      const closedEnd =
        lastRoute.endedAt ?? lastRoute.lastPointAt ?? lastRoute.startedAt;
      if (input.ts.getTime() <= closedEnd.getTime()) return;

      if (
        minMoveM > 0 &&
        lastRoute.endLat !== null &&
        lastRoute.endLon !== null
      ) {
        const movedFromLastClosedM = haversineMeters(
          lastRoute.endLat,
          lastRoute.endLon,
          input.lat,
          input.lon,
        );
        // Evitar abrir recorridos vacíos mientras la mascota permanece quieta
        if (movedFromLastClosedM < minMoveM) {
          return;
        }
      }
    }

    if (!route) {
      route = await this.historyRepository.createRoute({
        petId,
        deviceId: input.deviceId,
        status: 'open',
        startedAt: input.ts,
        endedAt: null,
        lastPointAt: input.ts,
        distanceM: 0,
        durationS: 0,
        pointCount: 0,
        startLat: input.lat,
        startLon: input.lon,
        endLat: input.lat,
        endLon: input.lon,
      });
    }

    const inserted = await this.historyRepository.insertPointIgnoreDuplicate({
      routeId: route.id,
      deviceId: input.deviceId,
      ts: input.ts,
      lat: input.lat,
      lon: input.lon,
      hdop: input.hdop ?? null,
      fix: input.fix ?? null,
      batteryPct: input.batteryPct ?? null,
    });

    if (!inserted) return;

    if (
      route.pointCount > 0 &&
      route.endLat !== null &&
      route.endLon !== null
    ) {
      route.distanceM += haversineMeters(
        route.endLat,
        route.endLon,
        input.lat,
        input.lon,
      );
    }

    route.pointCount += 1;
    route.endLat = input.lat;
    route.endLon = input.lon;
    route.lastPointAt = input.ts;
    route.durationS = Math.max(
      0,
      Math.floor((input.ts.getTime() - route.startedAt.getTime()) / 1000),
    );

    await this.historyRepository.saveRoute(route);
  }

  async listTrips(
    userId: string,
    petId: string,
    query: ListTripsQueryDto,
  ): Promise<PaginatedResponse<TripSummaryResponse>> {
    await this.petsService.findOne(userId, petId);
    await this.closeExpiredTrips(petId);

    const now = new Date();
    const to = query.to ? new Date(query.to) : now;
    const from = query.from
      ? new Date(query.from)
      : new Date(to.getTime() - DEFAULT_TRIPS_DAYS * 24 * 60 * 60 * 1000);

    if (
      Number.isNaN(from.getTime()) ||
      Number.isNaN(to.getTime()) ||
      from > to
    ) {
      throw new BadRequestException({
        code: 'INVALID_RANGE',
        message: 'El rango de fechas (from/to) es inválido.',
      });
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [routes, total] = await this.historyRepository.findRoutesPaginated(
      petId,
      from,
      to,
      page,
      limit,
    );

    return {
      data: routes.map(toTripSummary),
      meta: { page, limit, total },
    };
  }

  async getTripDetail(
    userId: string,
    petId: string,
    tripId: string,
  ): Promise<TripDetailResponse> {
    await this.petsService.findOne(userId, petId);
    await this.closeExpiredTrips(petId);

    const route = await this.historyRepository.findRouteById(petId, tripId);
    if (!route) {
      throw new NotFoundException({
        code: 'TRIP_NOT_FOUND',
        message: 'El recorrido no existe.',
      });
    }

    const points = await this.historyRepository.findPointsByRoute(route.id);

    return {
      id: route.id,
      status: route.status,
      startedAt: route.startedAt.toISOString(),
      endedAt:
        route.status === 'closed' && route.endedAt
          ? route.endedAt.toISOString()
          : null,
      durationS: route.durationS,
      distanceM: Math.round(route.distanceM),
      points: points.map((p) => ({
        ts: p.ts.toISOString(),
        lat: p.lat,
        lon: p.lon,
      })),
    };
  }

  async getStats(
    userId: string,
    petId: string,
    query: TripStatsQueryDto,
  ): Promise<TripStatsResponse> {
    await this.petsService.findOne(userId, petId);
    await this.closeExpiredTrips(petId);

    const group = query.group ?? 'day';
    if (group !== 'day' && group !== 'week') {
      throw new BadRequestException({
        code: 'INVALID_GROUP',
        message: 'El parámetro group debe ser "day" o "week".',
      });
    }

    const timezone = this.resolveTimeZone(query.tz);
    const todayLocal = formatDateInTimeZone(new Date(), timezone);
    const defaultDays = group === 'week' ? 27 : 6;
    const defaultFromDate = parseDateOnlyUtc(todayLocal);
    defaultFromDate.setUTCDate(defaultFromDate.getUTCDate() - defaultDays);

    const fromStr = query.from || toUtcDateKey(defaultFromDate);
    const toStr = query.to || todayLocal;

    if (
      !DATE_ONLY_REGEX.test(fromStr) ||
      !DATE_ONLY_REGEX.test(toStr) ||
      fromStr > toStr
    ) {
      throw new BadRequestException({
        code: 'INVALID_RANGE',
        message: 'El rango de fechas (YYYY-MM-DD) es inválido.',
      });
    }

    // Construir todos los períodos del rango en cero (lunes si es por semana)
    const buckets = this.buildEmptyBuckets(group, fromStr, toStr);

    // Traer con margen de ±1 día en UTC para cubrir cualquier zona horaria
    const rangeStartUtc = parseDateOnlyUtc(fromStr);
    rangeStartUtc.setUTCDate(rangeStartUtc.getUTCDate() - 7);
    const rangeEndUtc = parseDateOnlyUtc(toStr);
    rangeEndUtc.setUTCDate(rangeEndUtc.getUTCDate() + 2);

    const routes = await this.historyRepository.findRoutesInRange(
      petId,
      rangeStartUtc,
      rangeEndUtc,
    );

    for (const route of routes) {
      const localDate = formatDateInTimeZone(route.startedAt, timezone);
      if (localDate < fromStr || localDate > toStr) continue;

      const key = group === 'week' ? startOfMonday(localDate) : localDate;
      const bucket = buckets.get(key);
      if (bucket) {
        bucket.tripCount += 1;
        bucket.distanceM += Math.round(route.distanceM);
        bucket.durationS += route.durationS;
      }
    }

    return {
      group,
      timezone,
      data: Array.from(buckets.values()),
    };
  }

  private async closeExpiredTrips(petId: string): Promise<void> {
    const cutoff = new Date(Date.now() - getIdleTimeoutMs());
    await this.historyRepository.closeExpiredOpenRoutes(petId, cutoff);
  }

  private resolveTimeZone(tz?: string): string {
    const candidate = tz?.trim() || DEFAULT_TIMEZONE;
    try {
      new Intl.DateTimeFormat('en-CA', { timeZone: candidate });
      return candidate;
    } catch {
      return DEFAULT_TIMEZONE;
    }
  }

  private buildEmptyBuckets(
    group: StatsGroup,
    fromStr: string,
    toStr: string,
  ): Map<string, TripStatItem> {
    const buckets = new Map<string, TripStatItem>();
    const startKey = group === 'week' ? startOfMonday(fromStr) : fromStr;
    const cursor = parseDateOnlyUtc(startKey);
    const end = parseDateOnlyUtc(toStr);
    const stepDays = group === 'week' ? 7 : 1;

    let safety = 0;
    while (cursor <= end && safety < 366) {
      const key = toUtcDateKey(cursor);
      buckets.set(key, {
        periodStart: key,
        tripCount: 0,
        distanceM: 0,
        durationS: 0,
      });
      cursor.setUTCDate(cursor.getUTCDate() + stepDays);
      safety += 1;
    }

    return buckets;
  }
}
