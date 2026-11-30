import { Controller, Get } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

@ApiTags('system')
@Public()
@Controller()
export class AppController {
  @Get('health')
  @ApiOperation({ summary: 'Estado del servicio backend' })
  getHealth() {
    return { status: 'ok', service: 'huella-api' };
  }

  @Get('capabilities')
  @ApiOperation({
    summary: 'Descubrimiento de versión de API y variantes soportadas',
  })
  getCapabilities() {
    return {
      apiVersion: '1',
      variants: ['history-routes'],
    };
  }
}
