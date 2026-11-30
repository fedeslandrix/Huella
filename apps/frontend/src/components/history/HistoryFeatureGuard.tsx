'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, Route } from 'lucide-react';
import { useCapabilities } from '@/hooks/useCapabilities';
import { Alert } from '@/components/ui/Alert';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';

interface HistoryFeatureGuardProps {
  petId: string;
  children: ReactNode;
}

export function HistoryFeatureGuard({
  petId,
  children,
}: HistoryFeatureGuardProps) {
  const capabilities = useCapabilities();

  if (capabilities.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (capabilities.isError) {
    return (
      <div className="space-y-4">
        <Link
          href={`/mascotas/${encodeURIComponent(petId)}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-cocoa-600 hover:text-cocoa-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a la mascota
        </Link>
        <Alert
          tone="warning"
          title="No se pudo verificar la disponibilidad del historial"
          message="El servidor no respondió al consultar sus capacidades. Reintentá para acceder a los recorridos."
          onRetry={() => capabilities.refetch()}
        />
      </div>
    );
  }

  if (!capabilities.hasHistoryRoutes) {
    return (
      <div className="space-y-4">
        <Link
          href={`/mascotas/${encodeURIComponent(petId)}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-cocoa-600 hover:text-cocoa-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a la mascota
        </Link>
        <EmptyState
          icon={<Route className="h-6 w-6" />}
          title="Historial de recorridos no disponible"
          description="El backend conectado actualmente opera en modo base y no anuncia la variante history-routes."
        />
      </div>
    );
  }

  return <>{children}</>;
}
