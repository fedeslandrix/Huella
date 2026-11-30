import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import type {
  AuthTokenResponse,
  LoginDto,
  RegisterDto,
} from './dto/auth.dto.js';
import { UsersRepository } from './users.repository.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenService: TokenService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthTokenResponse> {
    const existing = await this.usersRepository.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException({
        code: 'EMAIL_TAKEN',
        message: 'Ya existe una cuenta registrada con ese correo electrónico.',
      });
    }

    const passwordHash = await this.passwordHasher.hash(dto.password);
    const user = await this.usersRepository.create({
      email: dto.email,
      passwordHash,
      name: dto.name,
      phone: dto.phone ?? null,
    });

    const issued = await this.tokenService.issue(user.id, {
      method: 'password',
      claims: { amr: ['pwd'] },
    });

    return {
      accessToken: issued.accessToken,
      tokenType: 'Bearer',
      expiresIn: issued.expiresIn,
    };
  }

  async login(dto: LoginDto): Promise<AuthTokenResponse> {
    const found = await this.usersRepository.findCredentialsByEmail(dto.email);
    const valid = await this.passwordHasher.verify(
      dto.password,
      found?.passwordHash,
    );

    if (!valid || !found) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Correo electrónico o contraseña incorrectos.',
      });
    }

    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      const upgradedHash = await this.passwordHasher.hash(dto.password);
      await this.usersRepository.updatePasswordHash(
        found.user.id,
        upgradedHash,
      );
    }

    const issued = await this.tokenService.issue(found.user.id, {
      method: 'password',
      claims: { amr: ['pwd'] },
    });

    return {
      accessToken: issued.accessToken,
      tokenType: 'Bearer',
      expiresIn: issued.expiresIn,
    };
  }
}
