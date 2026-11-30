import { Global, Inject, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UserEntity } from '../auth/entities/user.entity.js';
import { DeviceEntity } from '../devices/entities/device.entity.js';
import { PairingWindowEntity } from '../devices/entities/pairing-window.entity.js';
import { LocationPointEntity } from '../history/entities/location-point.entity.js';
import { RouteEntity } from '../history/entities/route.entity.js';
import { PetEntity } from '../pets/entities/pet.entity.js';
import { DATA_SOURCE } from './database.constants.js';

@Global()
@Module({
  providers: [
    {
      provide: DATA_SOURCE,
      useFactory: async () => {
        const logger = new Logger(DatabaseModule.name);
        const dataSource = new DataSource({
          type: 'postgres',
          host: process.env.DB_HOST ?? 'localhost',
          port: Number(process.env.DB_PORT ?? 5432),
          username: process.env.DB_USER,
          password: process.env.DB_PASSWORD,
          database: process.env.DB_NAME,
          entities: [
            UserEntity,
            PetEntity,
            DeviceEntity,
            PairingWindowEntity,
            RouteEntity,
            LocationPointEntity,
          ],
          synchronize:
            process.env.DB_SYNCHRONIZE === 'true' ||
            process.env.NODE_ENV !== 'production',
        });

        await dataSource.initialize();
        logger.log(
          `Conectado a PostgreSQL (${process.env.DB_HOST ?? 'localhost'}:${process.env.DB_PORT ?? 5432}/${process.env.DB_NAME})`,
        );
        return dataSource;
      },
    },
  ],
  exports: [DATA_SOURCE],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(
    @Inject(DATA_SOURCE) private readonly dataSource: DataSource,
  ) {}

  async onModuleDestroy() {
    if (this.dataSource.isInitialized) {
      await this.dataSource.destroy();
    }
  }
}
