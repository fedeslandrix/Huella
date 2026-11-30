import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class ListTripsQueryDto {
  @ApiPropertyOptional({ example: '2026-11-01T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ example: '2026-11-30T23:59:59.999Z' })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({ example: 1, minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ example: 20, minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

export class TripStatsQueryDto {
  @ApiPropertyOptional({ enum: ['day', 'week'], default: 'day' })
  @IsOptional()
  @IsString()
  group?: string;

  @ApiPropertyOptional({ example: '2026-11-20' })
  @IsOptional()
  @IsString()
  from?: string;

  @ApiPropertyOptional({ example: '2026-11-29' })
  @IsOptional()
  @IsString()
  to?: string;

  @ApiPropertyOptional({ example: 'America/Argentina/Buenos_Aires' })
  @IsOptional()
  @IsString()
  tz?: string;
}

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface TripPointResponse {
  ts: string;
  lat: number;
  lon: number;
}

export type TripStatus = 'open' | 'closed';

export interface TripSummaryResponse {
  id: string;
  status: TripStatus;
  startedAt: string;
  endedAt: string | null;
  durationS: number;
  distanceM: number;
  pointCount: number;
  start: GeoPoint | null;
  end: GeoPoint | null;
}

export interface TripDetailResponse {
  id: string;
  status: TripStatus;
  startedAt: string;
  endedAt: string | null;
  durationS: number;
  distanceM: number;
  points: TripPointResponse[];
}

export type StatsGroup = 'day' | 'week';

export interface TripStatItem {
  periodStart: string;
  tripCount: number;
  distanceM: number;
  durationS: number;
}

export interface TripStatsResponse {
  group: StatsGroup;
  timezone: string;
  data: TripStatItem[];
}
