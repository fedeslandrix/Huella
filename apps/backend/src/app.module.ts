import { Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { OvenbirdModule } from '@ovenbird/node/nest';
import { AppController } from './app.controller.js';
import { AuthModule } from './auth/auth.module.js';
import { DatabaseModule } from './db/database.module.js';
import { DevicesModule } from './devices/devices.module.js';
import { OvenbirdEventsService } from './devices/ovenbird-events.service.js';
import { HistoryModule } from './history/history.module.js';
import { PetsModule } from './pets/pets.module.js';

try {
  process.loadEnvFile('../../.env');
} catch {
  // En Docker las variables vienen inyectadas por environment / env_file
}

type JwtTtl = `${number}${'ms' | 's' | 'm' | 'h' | 'd' | 'w'}`;

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Falta configurar la variable de entorno obligatoria: ${name}`,
    );
  }
  return value;
}

function parseJwtTtl(raw: string | undefined): JwtTtl {
  const value = (raw ?? '1h').trim();
  if (!/^\d+(ms|s|m|h|d|w)$/.test(value)) {
    throw new Error(
      `JWT_TTL inválido ("${value}"). Usá un formato como 15m, 1h o 7d.`,
    );
  }
  return value as JwtTtl;
}

@Module({
  imports: [
    DatabaseModule,
    AuthenticationModule.forRootAsync({
      useFactory: () => ({
        accessToken: {
          key: requireEnv('JWT_SECRET'),
          issuer: 'huella-api',
          audience: 'huella-web',
          ttl: parseJwtTtl(process.env.JWT_TTL),
        },
        refreshToken: false,
      }),
    }),
    OvenbirdModule.forRoot({
      baseUrl: requireEnv('OVENBIRD_URL'),
      clientId: requireEnv('OVENBIRD_CLIENT_ID'),
      clientSecret: requireEnv('OVENBIRD_CLIENT_SECRET'),
    }),
    AuthModule,
    PetsModule,
    DevicesModule,
    HistoryModule,
  ],
  controllers: [AppController],
  providers: [OvenbirdEventsService],
})
export class AppModule {}
