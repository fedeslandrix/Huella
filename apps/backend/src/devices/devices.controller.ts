import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PaginationQueryDto } from '../common/dto/pagination.dto.js';
import { DevicesService } from './devices.service.js';
import {
  CreateEmbedTokenDto,
  CreatePairingCodeDto,
} from './dto/device.dto.js';

@ApiTags('devices')
@ApiBearerAuth()
@Controller()
export class DevicesController {
  constructor(private readonly devicesService: DevicesService) {}

  @Post('pairing-codes')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Generar código de emparejamiento en Ovenbird Cloud' })
  createPairingCode(
    @CurrentUser('id') userId: string,
    @Body() dto: CreatePairingCodeDto,
  ) {
    return this.devicesService.createPairingCode(userId, dto);
  }

  @Get('devices')
  @ApiOperation({
    summary: 'Listar dispositivos vinculados al usuario o libres en ventana activa',
  })
  listDevices(
    @CurrentUser('id') userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.devicesService.listDevices(userId, query);
  }

  @Post('embed-token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Emitir Embed JWT temporal de Ovenbird para el mapa del frontend',
  })
  createEmbedToken(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateEmbedTokenDto,
  ) {
    return this.devicesService.createEmbedToken(userId, dto);
  }
}
