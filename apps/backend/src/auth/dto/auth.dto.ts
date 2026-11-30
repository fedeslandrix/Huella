import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'lucas@mail.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Segura1234', minLength: 8 })
  @IsString()
  @MinLength(8)
  password!: string;

  @ApiProperty({ example: 'Lucas' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: '+54 223 555-1234', nullable: true })
  @IsOptional()
  @IsString()
  phone?: string | null;
}

export class LoginDto {
  @ApiProperty({ example: 'lucas@mail.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Segura1234' })
  @IsString()
  @IsNotEmpty()
  password!: string;
}

export interface AuthTokenResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

export interface UserResponse {
  id: string;
  email: string;
  name: string;
  phone?: string | null;
}
