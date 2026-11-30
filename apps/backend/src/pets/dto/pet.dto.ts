import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

export type PetSpecies = 'dog' | 'cat' | 'other' | string;

export class CreatePetDto {
  @ApiProperty({ example: 'Luna' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'dog', enum: ['dog', 'cat', 'other'] })
  @IsString()
  @IsNotEmpty()
  species!: PetSpecies;

  @ApiPropertyOptional({ example: 'Labrador', nullable: true })
  @IsOptional()
  @IsString()
  breed?: string | null;

  @ApiPropertyOptional({ example: '2021-03-14', nullable: true })
  @IsOptional()
  @IsDateString()
  birthDate?: string | null;

  @ApiPropertyOptional({ example: 'https://example.com/luna.jpg', nullable: true })
  @IsOptional()
  @IsString()
  photoUrl?: string | null;
}

export class UpdatePetDto {
  @ApiPropertyOptional({ example: 'Luna Sol' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional({ example: 'dog', enum: ['dog', 'cat', 'other'] })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  species?: PetSpecies;

  @ApiPropertyOptional({ example: 'Labrador', nullable: true })
  @IsOptional()
  @IsString()
  breed?: string | null;

  @ApiPropertyOptional({ example: '2021-03-14', nullable: true })
  @IsOptional()
  @IsDateString()
  birthDate?: string | null;

  @ApiPropertyOptional({ example: 'https://example.com/luna.jpg', nullable: true })
  @IsOptional()
  @IsString()
  photoUrl?: string | null;
}

export class LinkDeviceDto {
  @ApiProperty({ example: '5d8ad070-5587-49b8-8160-21de9e9b9ab3' })
  @IsString()
  @IsNotEmpty()
  deviceId!: string;
}

export interface PetResponse {
  id: string;
  name: string;
  species: PetSpecies;
  breed?: string | null;
  birthDate?: string | null;
  photoUrl?: string | null;
  deviceId: string | null;
  createdAt: string;
  updatedAt: string;
}
