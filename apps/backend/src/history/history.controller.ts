import { Controller, Get, Param, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  ApiBearerAuth,
  ApiExtension,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ListTripsQueryDto, TripStatsQueryDto } from './dto/history.dto.js';
import { HistoryService } from './history.service.js';

/**
 * Endpoints propios de la variante Grupo 5: `history-routes`.
 */
@ApiTags('history-routes')
@ApiBearerAuth()
@Controller('pets/:petId')
export class HistoryController {
  constructor(private readonly historyService: HistoryService) {}

  @Get('trips')
  @ApiExtension('x-variant', 'history-routes')
  @ApiOperation({ summary: 'Listar recorridos paginados de una mascota' })
  listTrips(
    @CurrentUser('id') userId: string,
    @Param('petId') petId: string,
    @Query() query: ListTripsQueryDto,
  ) {
    return this.historyService.listTrips(userId, petId, query);
  }

  @Get('trips/:tripId')
  @ApiExtension('x-variant', 'history-routes')
  @ApiOperation({
    summary: 'Obtener detalle y trazado completo (puntos GPS) de un recorrido',
  })
  getTripDetail(
    @CurrentUser('id') userId: string,
    @Param('petId') petId: string,
    @Param('tripId') tripId: string,
  ) {
    return this.historyService.getTripDetail(userId, petId, tripId);
  }

  @Get('stats')
  @ApiExtension('x-variant', 'history-routes')
  @ApiOperation({
    summary: 'Totales diarios o semanales de recorridos, distancia y duración',
  })
  getStats(
    @CurrentUser('id') userId: string,
    @Param('petId') petId: string,
    @Query() query: TripStatsQueryDto,
  ) {
    return this.historyService.getStats(userId, petId, query);
  }
}
