'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Compass, LogOut, PawPrint } from 'lucide-react';
import { useCurrentUser, useLogout } from '@/hooks/useAuth';
import { useCapabilities } from '@/hooks/useCapabilities';
import { MOCK_MODE } from '@/lib/config';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';

export function AppHeader() {
  const pathname = usePathname();
  const userQuery = useCurrentUser();
  const capabilities = useCapabilities();
  const logout = useLogout();

  const isMascotasActive =
    pathname === '/mascotas' || pathname.startsWith('/mascotas/');

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-cream-300 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link
              href="/mascotas"
              className="flex items-center gap-2.5 text-cocoa-900 transition-opacity hover:opacity-85"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cocoa-800 text-cream-50 shadow-sm">
                <Compass className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="flex flex-col leading-tight">
                <span className="text-base font-bold tracking-tight text-cocoa-900">
                  Huella
                </span>
                <span className="text-[11px] font-medium text-cocoa-500">
                  Seguimiento IoT · Grupo 5
                </span>
              </span>
            </Link>

            <nav
              aria-label="Navegación principal"
              className="hidden items-center gap-1 sm:flex"
            >
              <Link
                href="/mascotas"
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                  isMascotasActive
                    ? 'bg-cocoa-800 text-cream-50 shadow-sm'
                    : 'text-cocoa-700 hover:bg-cream-200 hover:text-cocoa-900'
                }`}
              >
                <PawPrint className="h-4 w-4" aria-hidden="true" />
                Mis mascotas
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {MOCK_MODE && (
              <span
                title="NEXT_PUBLIC_MOCK_MODE=true: usando datos simulados en memoria"
                className="rounded-full border border-cocoa-200 bg-cream-200 px-2.5 py-1 text-xs font-medium text-cocoa-700"
              >
                Modo mock
              </span>
            )}

            {userQuery.data && (
              <div className="hidden text-right sm:block">
                <p className="text-sm font-semibold leading-none text-cocoa-900">
                  {userQuery.data.name}
                </p>
                <p className="mt-0.5 text-xs text-cocoa-500">
                  {userQuery.data.email}
                </p>
              </div>
            )}

            <Button
              variant="secondary"
              size="sm"
              loading={logout.isPending}
              onClick={() => logout.mutate()}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Salir</span>
            </Button>
          </div>
        </div>
      </header>

      {capabilities.isError && (
        <div className="mx-auto mt-4 max-w-7xl px-4 sm:px-6 lg:px-8">
          <Alert
            tone="warning"
            title="No se pudieron consultar las capacidades del servidor"
            message="Las funciones adicionales (como historial de recorridos) pueden no estar visibles temporalmente."
            onRetry={() => capabilities.refetch()}
          />
        </div>
      )}
    </>
  );
}
