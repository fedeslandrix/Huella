import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PaginationQueryDto } from '../common/dto/pagination.dto.js';
import { CreatePetDto, LinkDeviceDto, UpdatePetDto } from './dto/pet.dto.js';
import { PetsService } from './pets.service.js';

@ApiTags('pets')
@ApiBearerAuth()
@Controller('pets')
export class PetsController {
  constructor(private readonly petsService: PetsService) {}

  @Get()
  @ApiOperation({ summary: 'Listar mascotas paginadas del usuario' })
  list(
    @CurrentUser('id') userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.petsService.list(userId, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Crear una nueva mascota' })
  create(@CurrentUser('id') userId: string, @Body() dto: CreatePetDto) {
    return this.petsService.create(userId, dto);
  }

  @Get(':petId')
  @ApiOperation({ summary: 'Obtener el detalle de una mascota' })
  findOne(
    @CurrentUser('id') userId: string,
    @Param('petId') petId: string,
  ) {
    return this.petsService.findOne(userId, petId);
  }

  @Patch(':petId')
  @ApiOperation({ summary: 'Actualizar parcialmente una mascota' })
  update(
    @CurrentUser('id') userId: string,
    @Param('petId') petId: string,
    @Body() dto: UpdatePetDto,
  ) {
    return this.petsService.update(userId, petId, dto);
  }

  @Delete(':petId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Eliminar una mascota (desvincula collar si tiene)' })
  remove(
    @CurrentUser('id') userId: string,
    @Param('petId') petId: string,
  ) {
    return this.petsService.remove(userId, petId);
  }

  @Put(':petId/device')
  @ApiOperation({ summary: 'Vincular un dispositivo Ovenbird a una mascota' })
  linkDevice(
    @CurrentUser('id') userId: string,
    @Param('petId') petId: string,
    @Body() dto: LinkDeviceDto,
  ) {
    return this.petsService.linkDevice(userId, petId, dto);
  }

  @Delete(':petId/device')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Desvincular el dispositivo actual de una mascota' })
  unlinkDevice(
    @CurrentUser('id') userId: string,
    @Param('petId') petId: string,
  ) {
    return this.petsService.unlinkDevice(userId, petId);
  }
}
