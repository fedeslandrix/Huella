'use client';

import { useMemo } from 'react';
import {
  BatteryIndicator,
  OnlineBadge,
  useDeviceStatus,
} from '@ovenbird/react';
import { Battery, Clock, Radio, Wifi } from 'lucide-react';
import { MOCK_MODE } from '@/lib/config';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import { Alert } from '@/components/ui/Alert';
import { Skeleton } from '@/components/ui/Skeleton';

interface LiveDeviceStatusProps {
  deviceId: string;
  petName?: string;
}

const MOCK_TELEMETRY: Record<
  string,
  { online: boolean; batteryPct: number; minutesAgo: number }
> = {
  dev_9f3a: { online: true, batteryPct: 84, minutesAgo: 1 },
  dev_4c2b: { online: true, batteryPct: 91, minutesAgo: 2 },
};

function StatusCardContent({
  deviceId,
  petName,
  online,
  batteryPct,
  lastSeenAt,
  loading,
  error,
}: {
  deviceId: string;
  petName?: string;
  online: boolean;
  batteryPct: number | null;
  lastSeenAt: string | null;
  loading: boolean;
  error?: Error;
}) {
  return (
    <div className="rounded-2xl border border-cream-300 bg-white p-4 shadow-warm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-200 pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-cream-200 text-cocoa-700">
            <Radio className="h-4 w-4" aria-hidden="true" />
          </span>
          <h3 className="text-sm font-bold text-cocoa-900">
            Estado del collar{petName ? ` — ${petName}` : ''}
          </h3>
        </div>
        <code className="rounded-lg bg-cream-100 px-2.5 py-0.5 font-mono text-xs text-cocoa-700">
          {deviceId}
        </code>
      </div>

      {loading ? (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : error ? (
        <Alert
          tone="warning"
          message="No se pudo obtener el estado en vivo desde la plataforma Ovenbird."
          className="mt-3"
        />
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-cream-50 p-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-cocoa-500">
              <Wifi className="h-3.5 w-3.5 text-cocoa-600" aria-hidden="true" />
              <span>Conexión</span>
            </div>
            <div className="mt-1.5">
              <OnlineBadge online={online} lastSeenAt={lastSeenAt} />
            </div>
          </div>

          <div className="rounded-xl bg-cream-50 p-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-cocoa-500">
              <Battery className="h-3.5 w-3.5 text-cocoa-600" aria-hidden="true" />
              <span>Batería</span>
            </div>
            <div className="mt-1.5">
              <BatteryIndicator pct={batteryPct} />
            </div>
          </div>

          <div className="rounded-xl bg-cream-50 p-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-cocoa-500">
              <Clock className="h-3.5 w-3.5 text-cocoa-600" aria-hidden="true" />
              <span>Última vez visto</span>
            </div>
            <p className="mt-1.5 text-sm font-semibold text-cocoa-900">
              {formatRelativeTime(lastSeenAt)}
            </p>
            {lastSeenAt && (
              <p className="text-xs text-cocoa-500">
                {formatDateTime(lastSeenAt)}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function RealLiveDeviceStatus({ deviceId, petName }: LiveDeviceStatusProps) {
  const { status, online, loading, error } = useDeviceStatus(deviceId);
  const rawBattery = status?.dps?.battery_pct?.value;
  const batteryPct = typeof rawBattery === 'number' ? rawBattery : null;
  const lastSeenAt = status?.lastSeenAt ?? null;

  return (
    <StatusCardContent
      deviceId={deviceId}
      petName={petName}
      online={online}
      batteryPct={batteryPct}
      lastSeenAt={lastSeenAt}
      loading={loading && !status}
      error={error}
    />
  );
}

function MockLiveDeviceStatus({ deviceId, petName }: LiveDeviceStatusProps) {
  const mock = useMemo(() => {
    const preset = MOCK_TELEMETRY[deviceId] ?? {
      online: true,
      batteryPct: 78,
      minutesAgo: 2,
    };
    return {
      online: preset.online,
      batteryPct: preset.batteryPct,
      lastSeenAt: new Date(Date.now() - preset.minutesAgo * 60_000).toISOString(),
    };
  }, [deviceId]);

  return (
    <StatusCardContent
      deviceId={deviceId}
      petName={petName}
      online={mock.online}
      batteryPct={mock.batteryPct}
      lastSeenAt={mock.lastSeenAt}
      loading={false}
    />
  );
}

/**
 * Muestra el estado en vivo de UN dispositivo mediante useDeviceStatus del SDK.
 * Se utiliza únicamente para la mascota seleccionada o la vista de detalle.
 */
export function LiveDeviceStatus(props: LiveDeviceStatusProps) {
  if (MOCK_MODE) {
    return <MockLiveDeviceStatus {...props} />;
  }
  return <RealLiveDeviceStatus {...props} />;
}
