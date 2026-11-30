import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { isLocation, type OvenbirdEvent } from '@ovenbird/node';
import { OvenbirdService } from '@ovenbird/node/nest';
import { HistoryService } from '../history/history.service.js';

const MIN_VALID_YEAR = 2020;

/**
 * Escucha el stream SSE de Ovenbird IoT Cloud para todo el tenant
 * y delega la persistencia de ubicaciones a `HistoryService` en orden por dispositivo.
 */
@Injectable()
export class OvenbirdEventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OvenbirdEventsService.name);
  private readonly queues = new Map<string, Promise<void>>();
  private subscription?: { close: () => void };

  constructor(
    private readonly ovenbird: OvenbirdService,
    private readonly historyService: HistoryService,
  ) {}

  onModuleInit() {
    this.logger.log('Suscribiendo al stream SSE de Ovenbird...');
    this.subscription = this.ovenbird.events.subscribe({
      types: ['device.report', 'device.online', 'device.offline'],
      onEvent: (event) => {
        const deviceId = event.data.deviceId;
        this.enqueue(deviceId, () => this.handleEvent(event));
      },
      onError: (err) => {
        this.logger.error(`Error en stream SSE de Ovenbird: ${err.message}`);
      },
    });
  }

  onModuleDestroy() {
    this.subscription?.close();
    this.logger.log('Suscripción al stream SSE de Ovenbird cerrada.');
  }

  private enqueue(deviceId: string, task: () => Promise<void>) {
    const prev = this.queues.get(deviceId) ?? Promise.resolve();
    const next = prev
      .then(task)
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error(`Error procesando evento de ${deviceId}: ${message}`);
      })
      .finally(() => {
        if (this.queues.get(deviceId) === next) {
          this.queues.delete(deviceId);
        }
      });
    this.queues.set(deviceId, next);
  }

  private resolveTimestamp(rawTs: string): Date {
    const parsed = new Date(rawTs);
    // Fallback por R11: si el firmware sin RTC envía ts=0 (1970) o inválido, usar hora actual
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.getUTCFullYear() < MIN_VALID_YEAR
    ) {
      return new Date();
    }
    return parsed;
  }

  private async handleEvent(event: OvenbirdEvent): Promise<void> {
    switch (event.type) {
      case 'device.report': {
        const { deviceId, ts, dps } = event.data;
        const location = dps.location;
        const batteryPct =
          typeof dps.battery_pct === 'number' ? dps.battery_pct : null;

        if (!isLocation(location)) return;

        const resolvedTs = this.resolveTimestamp(ts);

        await this.historyService.recordLocation({
          deviceId,
          ts: resolvedTs,
          lat: location.lat,
          lon: location.lon,
          hdop: location.hdop ?? null,
          fix: location.fix ?? null,
          batteryPct,
        });

        this.logger.log(
          `[device.report] deviceId=${deviceId} lat=${location.lat} lon=${location.lon} bat=${batteryPct ?? '-'}% ts=${resolvedTs.toISOString()}`,
        );
        break;
      }

      case 'device.online':
        this.logger.log(
          `[device.online] deviceId=${event.data.deviceId} ts=${event.data.ts}`,
        );
        break;

      case 'device.offline':
        this.logger.log(
          `[device.offline] deviceId=${event.data.deviceId} ts=${event.data.ts}`,
        );
        break;

      case 'command.updated':
        this.logger.log(
          `[command.updated] commandId=${event.data.commandId} status=${event.data.status}`,
        );
        break;
    }
  }
}
