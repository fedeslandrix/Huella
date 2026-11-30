'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPinOff } from 'lucide-react';
import { formatDateTime } from '@/lib/format';
import type { TripPoint } from '@/lib/types';
import { EmptyState } from '@/components/ui/EmptyState';

export interface TripMapProps {
  points: TripPoint[];
  isOpen?: boolean;
  height?: number;
}

function createPinIcon(label: string, colorHex: string) {
  return L.divIcon({
    className: 'trip-map-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:${colorHex};color:#fff;font-size:11px;font-weight:700;border:2.5px solid #fff;box-shadow:0 2px 8px rgba(42,27,18,0.35);">${label}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

export default function TripMapClient({
  points,
  isOpen = false,
  height = 440,
}: TripMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!containerRef.current || points.length === 0) return;

    const map = L.map(containerRef.current, {
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    if (points.length === 1) {
      const only = points[0];
      const latLng: [number, number] = [only.lat, only.lon];
      L.marker(latLng, { icon: createPinIcon('I', '#2E7D4F') })
        .addTo(map)
        .bindPopup(
          `<strong>Único punto registrado</strong><br/>${formatDateTime(only.ts)}`,
        )
        .openPopup();
      map.setView(latLng, 16);
    } else {
      const latLngs: [number, number][] = points.map((p) => [p.lat, p.lon]);

      const polyline = L.polyline(latLngs, {
        color: '#6F4E37',
        weight: 4,
        opacity: 0.92,
      }).addTo(map);

      const first = points[0];
      const last = points[points.length - 1];

      L.marker([first.lat, first.lon], { icon: createPinIcon('I', '#2E7D4F') })
        .addTo(map)
        .bindPopup(
          `<strong>Inicio del recorrido</strong><br/>${formatDateTime(first.ts)}`,
        );

      L.marker([last.lat, last.lon], {
        icon: createPinIcon(isOpen ? 'A' : 'F', isOpen ? '#B86E00' : '#6F4E37'),
      })
        .addTo(map)
        .bindPopup(
          `<strong>${isOpen ? 'Última posición (en curso)' : 'Fin del recorrido'}</strong><br/>${formatDateTime(last.ts)}`,
        );

      map.fitBounds(polyline.getBounds(), {
        padding: [36, 36],
        maxZoom: 17,
      });
    }

    return () => {
      map.remove();
    };
  }, [points, isOpen]);

  if (points.length === 0) {
    return (
      <EmptyState
        icon={<MapPinOff className="h-6 w-6" />}
        title="Sin puntos para dibujar"
        description="Este recorrido todavía no cuenta con coordenadas registradas para trazar en el mapa."
      />
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-cream-300 bg-white p-3.5 shadow-warm sm:p-4">
      <div
        ref={containerRef}
        data-testid="trip-map-canvas"
        style={{ height }}
        className="w-full overflow-hidden rounded-xl border border-cream-300 bg-cream-200"
      />
      <div className="flex flex-wrap items-center gap-4 text-xs text-cocoa-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#2E7D4F] text-[10px] font-bold text-white">
            I
          </span>
          Inicio
        </span>
        {points.length > 1 && (
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white ${
                isOpen ? 'bg-[#B86E00]' : 'bg-cocoa-600'
              }`}
            >
              {isOpen ? 'A' : 'F'}
            </span>
            {isOpen ? 'Último punto (en curso)' : 'Fin'}
          </span>
        )}
      </div>
    </div>
  );
}
