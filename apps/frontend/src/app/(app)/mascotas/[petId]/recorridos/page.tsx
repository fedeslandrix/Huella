'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  BarChart3,
  ChevronRight,
  Clock,
  MapPin,
  Route,
} from 'lucide-react';
import { useCapabilities } from '@/hooks/useCapabilities';
import { useTrips } from '@/hooks/useHistory';
import { usePet } from '@/hooks/usePets';
import { DEFAULT_PAGE_LIMIT } from '@/lib/config';
import { translateError } from '@/lib/errors';
import {
  formatDateTime,
  formatDistance,
  formatDuration,
  getDefaultTripsRange,
  toDateInputValue,
} from '@/lib/format';
import { HistoryFeatureGuard } from '@/components/history/HistoryFeatureGuard';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';

export default function PetTripsPage() {
  const params = useParams<{ petId: string }>();
  const petId = params.petId;

  const initialRange = useMemo(() => getDefaultTripsRange(), []);
  const [fromDate, setFromDate] = useState(() =>
    toDateInputValue(new Date(initialRange.from)),
  );
  const [toDate, setToDate] = useState(() =>
    toDateInputValue(new Date(initialRange.to)),
  );
  const [page, setPage] = useState(1);

  const capabilities = useCapabilities();
  const petQuery = usePet(petId);

  const filters = useMemo(() => {
    const fromIso = fromDate
      ? new Date(`${fromDate}T00:00:00.000`).toISOString()
      : undefined;
    const toIso = toDate
      ? new Date(`${toDate}T23:59:59.999`).toISOString()
      : undefined;
    return {
      from: fromIso,
      to: toIso,
      page,
      limit: DEFAULT_PAGE_LIMIT,
    };
  }, [fromDate, toDate, page]);

  const tripsQuery = useTrips(petId, filters, capabilities.hasHistoryRoutes);
  const trips = tripsQuery.data?.data ?? [];
  const meta = tripsQuery.data?.meta;
  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;

  return (
    <HistoryFeatureGuard petId={petId}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/mascotas/${encodeURIComponent(petId)}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-cocoa-600 hover:text-cocoa-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Volver a {petQuery.data?.name || 'la mascota'}
          </Link>

          <Link
            href={`/mascotas/${encodeURIComponent(petId)}/estadisticas`}
            className="inline-flex items-center gap-2 rounded-xl border border-cocoa-200 bg-white px-3.5 py-2 text-sm font-medium text-cocoa-800 shadow-sm hover:bg-cream-100"
          >
            <BarChart3 className="h-4 w-4 text-cocoa-700" aria-hidden="true" />
            Ver estadísticas
          </Link>
        </div>

        <section className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-cream-300 bg-gradient-to-r from-white via-cream-50 to-cream-200/70 p-5 shadow-warm sm:p-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-cocoa-500">
              Variante Grupo 5 · history-routes
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-cocoa-900">
              Recorridos{petQuery.data ? ` de ${petQuery.data.name}` : ''}
            </h1>
            <p className="mt-1 text-sm text-cocoa-600">
              Historial persistido de paseos. Por defecto se muestran los
              últimos 30 días.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-cream-300 bg-white p-3 shadow-warm">
            <div>
              <label
                htmlFor="trips-from"
                className="block text-xs font-medium text-cocoa-600"
              >
                Desde
              </label>
              <input
                id="trips-from"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="mt-1 rounded-xl border border-cocoa-200 bg-cream-50/40 px-2.5 py-1.5 text-sm text-cocoa-900 focus:border-cocoa-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-cocoa-200"
              />
            </div>

            <div>
              <label
                htmlFor="trips-to"
                className="block text-xs font-medium text-cocoa-600"
              >
                Hasta
              </label>
              <input
                id="trips-to"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="mt-1 rounded-xl border border-cocoa-200 bg-cream-50/40 px-2.5 py-1.5 text-sm text-cocoa-900 focus:border-cocoa-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-cocoa-200"
              />
            </div>
          </div>
        </section>

        {tripsQuery.isError && (
          <Alert
            tone="error"
            title="No se pudieron cargar los recorridos"
            message={translateError(tripsQuery.error)}
            onRetry={() => tripsQuery.refetch()}
          />
        )}

        {tripsQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
        ) : trips.length === 0 ? (
          <EmptyState
            icon={<Route className="h-6 w-6" />}
            title="No hay recorridos en este período"
            description="Cuando el collar registre movimiento en el rango de fechas seleccionado, los paseos aparecerán aquí."
          />
        ) : (
          <div className="space-y-3">
            {trips.map((trip) => {
              const isOpen = trip.status === 'open';
              return (
                <Link
                  key={trip.id}
                  href={`/mascotas/${encodeURIComponent(petId)}/recorridos/${encodeURIComponent(trip.id)}`}
                  className="block rounded-2xl border border-cream-300 bg-white p-4 shadow-warm transition-all hover:border-cocoa-400"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-cocoa-900">
                          {formatDateTime(trip.startedAt)}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            isOpen
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-cream-200 text-cocoa-800'
                          }`}
                        >
                          {isOpen ? 'En curso' : 'Finalizado'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-cocoa-600">
                        <span className="inline-flex items-center gap-1.5">
                          <Route
                            className="h-4 w-4 text-cocoa-600"
                            aria-hidden="true"
                          />
                          <strong className="font-semibold text-cocoa-900">
                            {formatDistance(trip.distanceM)}
                          </strong>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Clock
                            className="h-4 w-4 text-cocoa-600"
                            aria-hidden="true"
                          />
                          {formatDuration(trip.durationS)}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin
                            className="h-4 w-4 text-cocoa-600"
                            aria-hidden="true"
                          />
                          {trip.pointCount}{' '}
                          {trip.pointCount === 1 ? 'punto' : 'puntos'}
                        </span>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 text-sm font-semibold text-cocoa-700">
                      Ver mapa
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              );
            })}

            {totalPages > 1 && (
              <div className="flex items-center justify-between rounded-2xl border border-cream-300 bg-white px-4 py-3 text-sm shadow-warm">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Anterior
                </Button>
                <span className="text-cocoa-600">
                  Página {page} de {totalPages}
                  {meta ? ` (${meta.total} recorridos)` : ''}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Siguiente
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </HistoryFeatureGuard>
  );
}
