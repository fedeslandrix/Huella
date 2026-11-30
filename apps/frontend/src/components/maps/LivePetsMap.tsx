'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DeviceMap, OvenbirdProvider, type EmbedDevice } from '@ovenbird/react';
import { Compass, Link2, MapPin, Sparkles } from 'lucide-react';
import { requestEmbedToken } from '@/services/devices.service';
import { MOCK_MODE, OVENBIRD_URL } from '@/lib/config';
import { isApiErrorCode, translateError } from '@/lib/errors';
import { formatSpecies } from '@/lib/format';
import type { Pet } from '@/lib/types';
import { LiveDeviceStatus } from '@/components/devices/LiveDeviceStatus';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';

interface LivePetsMapProps {
  pets: Pet[];
  selectedPet: Pet | null;
  onSelectPetByDeviceId?: (deviceId: string) => void;
  onStartPairing?: () => void;
  height?: number;
  showSelectedStatus?: boolean;
}

const MOCK_TRAILS: Record<string, [number, number][]> = {
  dev_9f3a: [
    [-38.0068, -57.5452],
    [-38.0062, -57.5441],
    [-38.0056, -57.5432],
    [-38.0051, -57.5424],
    [-38.0046, -57.5418],
    [-38.0042, -57.5411],
  ],
  dev_4c2b: [
    [-38.0102, -57.5495],
    [-38.0098, -57.5488],
    [-38.0093, -57.5481],
    [-38.0089, -57.5474],
  ],
};

function getMockTrail(deviceId: string): [number, number][] {
  if (MOCK_TRAILS[deviceId]) return MOCK_TRAILS[deviceId];
  return [
    [-38.0076, -57.5462],
    [-38.0072, -57.5453],
    [-38.0067, -57.5446],
  ];
}

function MockLeafletLiveMap({
  deviceIds,
  followDeviceId,
  showTrail,
  height,
  petsByDeviceId,
  onSelectPetByDeviceId,
}: {
  deviceIds: string[];
  followDeviceId?: string;
  showTrail: boolean;
  height: number;
  petsByDeviceId: Map<string, Pet>;
  onSelectPetByDeviceId?: (deviceId: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import('leaflet').Map | null>(null);
  const onSelectRef = useRef(onSelectPetByDeviceId);
  const petsMapRef = useRef(petsByDeviceId);
  onSelectRef.current = onSelectPetByDeviceId;
  petsMapRef.current = petsByDeviceId;

  const idsKey = deviceIds.join(',');

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    let cancelled = false;
    let map: import('leaflet').Map | null = null;

    void (async () => {
      const loaded = await import('leaflet');
      const L = loaded.default ?? loaded;
      if (cancelled || !containerRef.current) return;

      const initialTrail = getMockTrail(
        followDeviceId || (idsKey ? idsKey.split(',')[0] : 'dev_9f3a'),
      );
      const initialCenter = initialTrail[initialTrail.length - 1];

      map = L.map(containerRef.current, { zoomControl: true }).setView(
        initialCenter,
        15,
      );
      mapRef.current = map;

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);

      const ids = idsKey ? idsKey.split(',') : [];
      for (const id of ids) {
        const trail = getMockTrail(id);
        const latest = trail[trail.length - 1];
        const pet = petsMapRef.current.get(id);
        const title = pet?.name ?? id;

        if (showTrail && trail.length > 1) {
          L.polyline(trail, {
            color: '#6F4E37',
            weight: 3.5,
            opacity: 0.85,
          }).addTo(map);
        }

        const icon = L.divIcon({
          className: 'ob-pin',
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        });

        const marker = L.marker(latest, { icon, title }).addTo(map);
        const subtitle = pet
          ? `${formatSpecies(pet.species)}${pet.breed ? ` · ${pet.breed}` : ''}`
          : id;
        marker.bindPopup(
          `<div style="font-family:inherit;color:#2A1B12;"><strong>${title}</strong><br/><span style="font-size:12px;color:#6F4E37;">${subtitle}</span></div>`,
        );
        marker.on('click', () => onSelectRef.current?.(id));
      }

      // Recalcular dimensiones si el contenedor estaba oculto (ej. tab móvil)
      setTimeout(() => {
        if (!cancelled) map?.invalidateSize();
      }, 100);
    })();

    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, showTrail]);

  useEffect(() => {
    if (!followDeviceId || !mapRef.current) return;
    const trail = getMockTrail(followDeviceId);
    const latest = trail[trail.length - 1];
    mapRef.current.panTo(latest);
  }, [followDeviceId]);

  return (
    <div
      ref={containerRef}
      data-testid="live-map-canvas"
      className="ob-map w-full overflow-hidden rounded-xl border border-cream-300"
      style={{ height }}
      aria-label="Mapa de mascotas en vivo"
    />
  );
}

/**
 * Envuelve OvenbirdProvider y DeviceMap del SDK @ovenbird/react.
 * Regla de la spec (sección 4.1 y 5.2):
 * - Nunca montar DeviceMap ni pedir embed-token si no existen dispositivos vinculados.
 * - Ante 409 NO_LINKED_DEVICES, mostrar estado vacío con CTA de vinculación.
 */
export function LivePetsMap({
  pets,
  selectedPet,
  onSelectPetByDeviceId,
  onStartPairing,
  height = 460,
  showSelectedStatus = true,
}: LivePetsMapProps) {
  const [noLinkedDevices, setNoLinkedDevices] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [showTrail, setShowTrail] = useState(true);

  const petsByDeviceId = useMemo(() => {
    const map = new Map<string, Pet>();
    for (const pet of pets) {
      if (pet.deviceId) {
        map.set(pet.deviceId, pet);
      }
    }
    return map;
  }, [pets]);

  const linkedDeviceIds = useMemo(
    () => Array.from(petsByDeviceId.keys()),
    [petsByDeviceId],
  );

  const getToken = useCallback(async () => {
    setTokenError(null);
    setNoLinkedDevices(false);
    try {
      const response = await requestEmbedToken();
      return response.token;
    } catch (error) {
      if (isApiErrorCode(error, 'NO_LINKED_DEVICES')) {
        setNoLinkedDevices(true);
      } else {
        setTokenError(translateError(error));
      }
      throw error;
    }
  }, []);

  const renderPopup = useCallback(
    (device: EmbedDevice) => {
      const pet = petsByDeviceId.get(device.deviceId);
      return (
        <div className="min-w-[150px] space-y-0.5 text-cocoa-900">
          <p className="text-sm font-bold">{pet?.name ?? device.name}</p>
          {pet && (
            <p className="text-xs text-cocoa-600">
              {formatSpecies(pet.species)}
              {pet.breed ? ` · ${pet.breed}` : ''}
            </p>
          )}
          <p className="font-mono text-[11px] text-cocoa-500">
            {device.deviceId}
          </p>
        </div>
      );
    },
    [petsByDeviceId],
  );

  if (linkedDeviceIds.length === 0 || noLinkedDevices) {
    return (
      <EmptyState
        icon={<MapPin className="h-6 w-6" />}
        title="Todavía no hay collares vinculados"
        description="Vinculá un collar a alguna de tus mascotas con la app Ovenbird Smart para ver su ubicación y estado en vivo en el mapa."
        action={
          onStartPairing ? (
            <Button onClick={onStartPairing}>
              <Link2 className="h-4 w-4" aria-hidden="true" />
              Vincular collar
            </Button>
          ) : undefined
        }
      />
    );
  }

  const followDeviceId = selectedPet?.deviceId ?? linkedDeviceIds[0];
  const statusPet = selectedPet?.deviceId
    ? selectedPet
    : petsByDeviceId.get(linkedDeviceIds[0]) ?? null;

  const mapHeader = (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-cream-200 text-cocoa-700">
          <Compass className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm font-bold text-cocoa-900">
            {statusPet ? `Siguiendo a ${statusPet.name}` : 'Ubicación en vivo'}
          </p>
          <p className="text-xs text-cocoa-500">
            {MOCK_MODE
              ? 'Mapa interactivo simulado (NEXT_PUBLIC_MOCK_MODE=true)'
              : 'Actualización automática vía Ovenbird IoT Cloud'}
          </p>
        </div>
      </div>

      <Button
        variant={showTrail ? 'primary' : 'secondary'}
        size="sm"
        onClick={() => setShowTrail((v) => !v)}
      >
        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
        {showTrail ? 'Rastro 30 min: Sí' : 'Rastro 30 min: No'}
      </Button>
    </div>
  );

  if (MOCK_MODE) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-cream-300 bg-white p-3.5 shadow-warm sm:p-4">
          {mapHeader}
          <MockLeafletLiveMap
            deviceIds={linkedDeviceIds}
            followDeviceId={followDeviceId}
            showTrail={showTrail}
            height={height}
            petsByDeviceId={petsByDeviceId}
            onSelectPetByDeviceId={onSelectPetByDeviceId}
          />
        </div>

        {showSelectedStatus && statusPet?.deviceId && (
          <LiveDeviceStatus
            deviceId={statusPet.deviceId}
            petName={statusPet.name}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {tokenError && (
        <Alert
          tone="error"
          title="Error al inicializar el mapa en vivo"
          message={tokenError}
          onRetry={() => {
            setTokenError(null);
            setRetryKey((k) => k + 1);
          }}
        />
      )}

      <OvenbirdProvider
        key={retryKey}
        baseUrl={OVENBIRD_URL}
        getToken={getToken}
      >
        <div className="rounded-2xl border border-cream-300 bg-white p-3.5 shadow-warm sm:p-4">
          {mapHeader}
          <DeviceMap
            deviceIds={linkedDeviceIds}
            followDeviceId={followDeviceId}
            showTrail={showTrail}
            trailMinutes={30}
            height={height}
            onMarkerClick={(deviceId) => onSelectPetByDeviceId?.(deviceId)}
            renderPopup={renderPopup}
          />
        </div>

        {showSelectedStatus && statusPet?.deviceId && (
          <LiveDeviceStatus
            deviceId={statusPet.deviceId}
            petName={statusPet.name}
          />
        )}
      </OvenbirdProvider>
    </div>
  );
}
