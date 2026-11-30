import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import type { PasswordHasher, TokenService } from '@nestjs/authentication';
import { AuthService } from './auth.service.js';
import type { UsersRepository } from './users.repository.js';

describe('AuthService', () => {
  let service: AuthService;
  let usersRepository: {
    findByEmail: jest.Mock<(...args: any[]) => any>;
    findCredentialsByEmail: jest.Mock<(...args: any[]) => any>;
    create: jest.Mock<(...args: any[]) => any>;
    updatePasswordHash: jest.Mock<(...args: any[]) => any>;
  };
  let passwordHasher: {
    hash: jest.Mock<(...args: any[]) => any>;
    verify: jest.Mock<(...args: any[]) => any>;
    needsRehash: jest.Mock<(...args: any[]) => any>;
  };
  let tokenService: {
    issue: jest.Mock<(...args: any[]) => any>;
  };

  beforeEach(() => {
    usersRepository = {
      findByEmail: jest.fn(),
      findCredentialsByEmail: jest.fn(),
      create: jest.fn(),
      updatePasswordHash: jest.fn(),
    };
    passwordHasher = {
      hash: jest.fn(),
      verify: jest.fn(),
      needsRehash: jest.fn(),
    };
    tokenService = {
      issue: jest.fn(),
    };

    service = new AuthService(
      usersRepository as unknown as UsersRepository,
      passwordHasher as unknown as PasswordHasher,
      tokenService as unknown as TokenService,
    );
  });

  it('registra un usuario nuevo, hashea la contraseña y emite Bearer token', async () => {
    usersRepository.findByEmail.mockResolvedValue(null);
    passwordHasher.hash.mockResolvedValue('$scrypt$hashed');
    usersRepository.create.mockResolvedValue({
      id: 'usr-1',
      email: 'lucas@mail.com',
      name: 'Lucas',
    });
    tokenService.issue.mockResolvedValue({
      accessToken: 'jwt-token-123',
      expiresIn: 3600,
    });

    const result = await service.register({
      email: 'lucas@mail.com',
      password: 'Password123',
      name: 'Lucas',
    });

    expect(passwordHasher.hash).toHaveBeenCalledWith('Password123');
    expect(usersRepository.create).toHaveBeenCalledWith({
      email: 'lucas@mail.com',
      passwordHash: '$scrypt$hashed',
      name: 'Lucas',
      phone: null,
    });
    expect(result).toEqual({
      accessToken: 'jwt-token-123',
      tokenType: 'Bearer',
      expiresIn: 3600,
    });
  });

  it('lanza 409 ConflictException (EMAIL_TAKEN) si el correo ya existe', async () => {
    usersRepository.findByEmail.mockResolvedValue({
      id: 'usr-1',
      email: 'lucas@mail.com',
      name: 'Lucas',
    });

    await expect(
      service.register({
        email: 'lucas@mail.com',
        password: 'Password123',
        name: 'Lucas',
      }),
    ).rejects.toThrow(ConflictException);

    expect(usersRepository.create).not.toHaveBeenCalled();
  });

  it('inicia sesión con credenciales válidas y actualiza el hash si needsRehash() es true', async () => {
    usersRepository.findCredentialsByEmail.mockResolvedValue({
      user: { id: 'usr-1', email: 'lucas@mail.com', name: 'Lucas' },
      passwordHash: '$scrypt$old',
    });
    passwordHasher.verify.mockResolvedValue(true);
    passwordHasher.needsRehash.mockReturnValue(true);
    passwordHasher.hash.mockResolvedValue('$scrypt$new');
    tokenService.issue.mockResolvedValue({
      accessToken: 'jwt-login-ok',
      expiresIn: 3600,
    });

    const result = await service.login({
      email: 'lucas@mail.com',
      password: 'Password123',
    });

    expect(usersRepository.updatePasswordHash).toHaveBeenCalledWith(
      'usr-1',
      '$scrypt$new',
    );
    expect(result).toEqual({
      accessToken: 'jwt-login-ok',
      tokenType: 'Bearer',
      expiresIn: 3600,
    });
  });

  it('lanza 401 UnauthorizedException (INVALID_CREDENTIALS) si la clave no coincide', async () => {
    usersRepository.findCredentialsByEmail.mockResolvedValue({
      user: { id: 'usr-1', email: 'lucas@mail.com', name: 'Lucas' },
      passwordHash: '$scrypt$old',
    });
    passwordHasher.verify.mockResolvedValue(false);

    await expect(
      service.login({
        email: 'lucas@mail.com',
        password: 'WrongPassword',
      }),
    ).rejects.toThrow(UnauthorizedException);

    expect(tokenService.issue).not.toHaveBeenCalled();
  });
});
