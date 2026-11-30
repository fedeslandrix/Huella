import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class CreatePairingCodeDto {
  @ApiPropertyOptional({ example: 'Collar Luna' })
  @IsOptional()
  @IsString()
  label?: string;
}

export interface PairingCodeResponse {
  code: string;
  expiresAt: string;
}

export class CreateEmbedTokenDto {
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  deviceIds?: string[];

  @ApiPropertyOptional({ example: 'pet-uuid' })
  @IsOptional()
  @IsString()
  petId?: string;

  @ApiPropertyOptional({ example: 900, minimum: 1, maximum: 3600 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3600)
  ttlS?: number;
}

export interface EmbedTokenResponse {
  token: string;
  expiresAt: string;
}

export interface DeviceResponse {
  deviceId: string;
  name: string;
  productId: string;
  online: boolean;
  lastSeenAt: string | null;
  petId: string | null;
}
