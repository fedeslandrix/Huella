import { Module } from '@nestjs/common';
import { DevicesModule } from '../devices/devices.module.js';
import { PetsModule } from '../pets/pets.module.js';
import { HistoryController } from './history.controller.js';
import { HistoryRepository } from './history.repository.js';
import { HistoryService } from './history.service.js';

@Module({
  imports: [PetsModule, DevicesModule],
  controllers: [HistoryController],
  providers: [HistoryService, HistoryRepository],
  exports: [HistoryService],
})
export class HistoryModule {}
