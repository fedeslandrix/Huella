'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, BarChart3, Clock, Route } from 'lucide-react';
import { useCapabilities } from '@/hooks/useCapabilities';
import { useTripStats } from '@/hooks/useHistory';
import { usePet } from '@/hooks/usePets';
import { translateError } from '@/lib/errors';
import {
  formatDateOnly,
  formatDistanceKm,
  formatDuration,
  getBrowserTimeZone,
  getDefaultStatsRange,
} from '@/lib/format';
import type { StatsGroup } from '@/lib/types';
import { HistoryFeatureGuard } from '@/components/history/HistoryFeatureGuard';
import { Alert } from '@/components/ui/Alert';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';

export default function PetStatsPage() {
  const params = useParams<{ petId: string }>();
  const petId = params.petId;

  const [group, setGroup] = useState<StatsGroup>('day');
  const [range, setRange] = useState(() => getDefaultStatsRange('day'));
  const timezone = useMemo(() => getBrowserTimeZone(), []);

  const capabilities = useCapabilities();
  const petQuery = usePet(petId);

  const statsQuery = useTripStats(
    petId,
    {
      group,
      from: range.from,
      to: range.to,
      tz: timezone,
    },
    capabilities.hasHistoryRoutes,
  );

  const items = useMemo(() => statsQuery.data?.data ?? [], [statsQuery.data]);

  const totals = useMemo(() => {
    return items.reduce(
      (acc, item) => ({
        distanceM: acc.distanceM + item.distanceM,
        tripCount: acc.tripCount + item.tripCount,
        durationS: acc.durationS + item.durationS,
      }),
      { distanceM: 0, tripCount: 0, durationS: 0 },
    );
  }, [items]);

  const handleGroupChange = (nextGroup: StatsGroup) => {
    setGroup(nextGroup);
    setRange(getDefaultStatsRange(nextGroup));
  };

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
            href={`/mascotas/${encodeURIComponent(petId)}/recorridos`}
            className="inline-flex items-center gap-2 rounded-xl border border-cocoa-200 bg-white px-3.5 py-2 text-sm font-medium text-cocoa-800 shadow-sm hover:bg-cream-100"
          >
            <Route className="h-4 w-4 text-cocoa-700" aria-hidden="true" />
            Ver recorridos
          </Link>
        </div>

        <section className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-cream-300 bg-gradient-to-r from-white via-cream-50 to-cream-200/70 p-5 shadow-warm sm:p-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-cocoa-500">
              Totales diarios y semanales
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-cocoa-900">
              Estadísticas{petQuery.data ? ` de ${petQuery.data.name}` : ''}
            </h1>
            <p className="mt-1 text-sm text-cocoa-600">
              Agrupado por {group === 'day' ? 'día' : 'semana'} · Zona horaria:{' '}
              <span className="font-semibold text-cocoa-800">
                {statsQuery.data?.timezone || timezone}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-cream-300 bg-white p-3 shadow-warm">
            <div>
              <span className="block text-xs font-medium text-cocoa-600">
                Agrupación
              </span>
              <div
                role="group"
                aria-label="Agrupación por período"
                className="mt-1 inline-flex rounded-xl bg-cream-200 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => handleGroupChange('day')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    group === 'day'
                      ? 'bg-cocoa-800 text-cream-50 shadow-sm'
                      : 'text-cocoa-700 hover:text-cocoa-900'
                  }`}
                >
                  Día
                </button>
                <button
                  type="button"
                  onClick={() => handleGroupChange('week')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    group === 'week'
                      ? 'bg-cocoa-800 text-cream-50 shadow-sm'
                      : 'text-cocoa-700 hover:text-cocoa-900'
                  }`}
                >
                  Semana
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="stats-from"
                className="block text-xs font-medium text-cocoa-600"
              >
                Desde
              </label>
              <input
                id="stats-from"
                type="date"
                value={range.from}
                onChange={(e) =>
                  setRange((prev) => ({ ...prev, from: e.target.value }))
                }
                className="mt-1 rounded-xl border border-cocoa-200 bg-cream-50/40 px-2.5 py-1.5 text-sm text-cocoa-900 focus:border-cocoa-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-cocoa-200"
              />
            </div>

            <div>
              <label
                htmlFor="stats-to"
                className="block text-xs font-medium text-cocoa-600"
              >
                Hasta
              </label>
              <input
                id="stats-to"
                type="date"
                value={range.to}
                onChange={(e) =>
                  setRange((prev) => ({ ...prev, to: e.target.value }))
                }
                className="mt-1 rounded-xl border border-cocoa-200 bg-cream-50/40 px-2.5 py-1.5 text-sm text-cocoa-900 focus:border-cocoa-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-cocoa-200"
              />
            </div>
          </div>
        </section>

        {statsQuery.isError && (
          <Alert
            tone="error"
            title="No se pudieron cargar las estadísticas"
            message={translateError(statsQuery.error)}
            onRetry={() => statsQuery.refetch()}
          />
        )}

        {statsQuery.isLoading ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
            <Skeleton className="h-64" />
          </div>
        ) : (
          <>
            {/* Resumen general del rango seleccionado */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-cream-300 bg-white p-5 shadow-warm">
                <div className="flex items-center gap-2 text-xs font-medium text-cocoa-500">
                  <Route className="h-4 w-4 text-cocoa-700" aria-hidden="true" />
                  Distancia total
                </div>
                <p className="mt-2 text-2xl font-bold text-cocoa-900">
                  {formatDistanceKm(totals.distanceM)}
                </p>
              </div>

              <div className="rounded-2xl border border-cream-300 bg-white p-5 shadow-warm">
                <div className="flex items-center gap-2 text-xs font-medium text-cocoa-500">
                  <BarChart3
                    className="h-4 w-4 text-cocoa-700"
                    aria-hidden="true"
                  />
                  Recorridos totales
                </div>
                <p className="mt-2 text-2xl font-bold text-cocoa-900">
                  {totals.tripCount}
                </p>
              </div>

              <div className="rounded-2xl border border-cream-300 bg-white p-5 shadow-warm">
                <div className="flex items-center gap-2 text-xs font-medium text-cocoa-500">
                  <Clock className="h-4 w-4 text-cocoa-700" aria-hidden="true" />
                  Duración total
                </div>
                <p className="mt-2 text-2xl font-bold text-cocoa-900">
                  {formatDuration(totals.durationS)}
                </p>
              </div>
            </div>

            {/* Detalle por período (incluye períodos con ceros) */}
            {items.length === 0 ? (
              <EmptyState
                icon={<BarChart3 className="h-6 w-6" />}
                title="Sin datos para el rango seleccionado"
                description="Ajustá las fechas para consultar el resumen diario o semanal de recorridos."
              />
            ) : (
              <div className="overflow-hidden rounded-2xl border border-cream-300 bg-white shadow-warm">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-cream-200 text-sm">
                    <thead className="bg-cream-100 text-left text-xs font-bold uppercase tracking-wider text-cocoa-600">
                      <tr>
                        <th scope="col" className="px-4 py-3">
                          {group === 'week' ? 'Semana desde (lunes)' : 'Fecha'}
                        </th>
                        <th scope="col" className="px-4 py-3 text-right">
                          Recorridos
                        </th>
                        <th scope="col" className="px-4 py-3 text-right">
                          Kilómetros
                        </th>
                        <th scope="col" className="px-4 py-3 text-right">
                          Duración total
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cream-200/70 bg-white">
                      {items.map((row) => (
                        <tr key={row.periodStart} className="hover:bg-cream-50">
                          <td className="whitespace-nowrap px-4 py-3 font-medium text-cocoa-900">
                            {formatDateOnly(row.periodStart)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-cocoa-700">
                            {row.tripCount}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-cocoa-900">
                            {formatDistanceKm(row.distanceM)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-cocoa-700">
                            {formatDuration(row.durationS)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </HistoryFeatureGuard>
  );
}
