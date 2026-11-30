'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Calendar, Clock, MapPin, Route } from 'lucide-react';
import { useCapabilities } from '@/hooks/useCapabilities';
import { useTrip } from '@/hooks/useHistory';
import { usePet } from '@/hooks/usePets';
import { isApiErrorStatus, translateError } from '@/lib/errors';
import {
  formatDateTime,
  formatDistanceKm,
  formatDuration,
} from '@/lib/format';
import { HistoryFeatureGuard } from '@/components/history/HistoryFeatureGuard';
import { TripMap } from '@/components/maps/TripMap';
import { Alert } from '@/components/ui/Alert';
import { Skeleton } from '@/components/ui/Skeleton';

export default function TripDetailPage() {
  const params = useParams<{ petId: string; tripId: string }>();
  const { petId, tripId } = params;

  const capabilities = useCapabilities();
  const petQuery = usePet(petId);
  const tripQuery = useTrip(petId, tripId, capabilities.hasHistoryRoutes);
  const trip = tripQuery.data;

  return (
    <HistoryFeatureGuard petId={petId}>
      <div className="space-y-6">
        <Link
          href={`/mascotas/${encodeURIComponent(petId)}/recorridos`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-cocoa-600 hover:text-cocoa-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Volver a Recorridos
        </Link>

        {tripQuery.isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-10 w-64" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
            <Skeleton className="h-[440px]" />
          </div>
        ) : tripQuery.isError ? (
          <Alert
            tone="error"
            title={
              isApiErrorStatus(tripQuery.error, 404)
                ? 'Recorrido no encontrado'
                : 'No se pudo cargar el recorrido'
            }
            message={translateError(tripQuery.error)}
            onRetry={
              isApiErrorStatus(tripQuery.error, 404)
                ? undefined
                : () => tripQuery.refetch()
            }
          />
        ) : trip ? (
          <>
            <section className="rounded-2xl border border-cream-300 bg-gradient-to-r from-white via-cream-50 to-cream-200/70 p-5 shadow-warm sm:p-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-cocoa-900">
                  Detalle del recorrido
                  {petQuery.data ? ` — ${petQuery.data.name}` : ''}
                </h1>
                <span
                  className={`inline-flex items-center rounded-full px-3 py-0.5 text-xs font-medium ${
                    trip.status === 'open'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-cream-200 text-cocoa-800'
                  }`}
                >
                  {trip.status === 'open' ? 'En curso' : 'Finalizado'}
                </span>
              </div>
              <p className="mt-1 text-sm text-cocoa-600">
                Iniciado el {formatDateTime(trip.startedAt)}
                {trip.status === 'closed' && trip.endedAt
                  ? ` · Finalizado el ${formatDateTime(trip.endedAt)}`
                  : ''}
              </p>
            </section>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-cream-300 bg-white p-4 shadow-warm">
                <div className="flex items-center gap-1.5 text-xs font-medium text-cocoa-500">
                  <Route className="h-4 w-4 text-cocoa-700" aria-hidden="true" />
                  Distancia
                </div>
                <p className="mt-2 text-2xl font-bold text-cocoa-900">
                  {formatDistanceKm(trip.distanceM)}
                </p>
              </div>

              <div className="rounded-2xl border border-cream-300 bg-white p-4 shadow-warm">
                <div className="flex items-center gap-1.5 text-xs font-medium text-cocoa-500">
                  <Clock className="h-4 w-4 text-cocoa-700" aria-hidden="true" />
                  Duración
                </div>
                <p className="mt-2 text-2xl font-bold text-cocoa-900">
                  {formatDuration(trip.durationS)}
                </p>
              </div>

              <div className="rounded-2xl border border-cream-300 bg-white p-4 shadow-warm">
                <div className="flex items-center gap-1.5 text-xs font-medium text-cocoa-500">
                  <Calendar
                    className="h-4 w-4 text-cocoa-700"
                    aria-hidden="true"
                  />
                  Estado
                </div>
                <p className="mt-2 text-lg font-bold text-cocoa-900">
                  {trip.status === 'open' ? 'En curso' : 'Finalizado'}
                </p>
              </div>

              <div className="rounded-2xl border border-cream-300 bg-white p-4 shadow-warm">
                <div className="flex items-center gap-1.5 text-xs font-medium text-cocoa-500">
                  <MapPin
                    className="h-4 w-4 text-cocoa-700"
                    aria-hidden="true"
                  />
                  Puntos GPS
                </div>
                <p className="mt-2 text-2xl font-bold text-cocoa-900">
                  {trip.points.length}
                </p>
              </div>
            </div>

            <section className="space-y-3">
              <h2 className="text-lg font-bold text-cocoa-900">
                Trazado en mapa
              </h2>
              <TripMap
                points={trip.points}
                isOpen={trip.status === 'open'}
                height={460}
              />
            </section>
          </>
        ) : null}
      </div>
    </HistoryFeatureGuard>
  );
}
