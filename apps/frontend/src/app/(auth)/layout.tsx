import type { ReactNode } from 'react';
import { Compass, MapPin, Radio, Route } from 'lucide-react';
import { MOCK_MODE } from '@/lib/config';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen grid-cols-1 bg-cream-100 lg:grid-cols-12">
      {/* Panel editorial marrón cálido (desktop) */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-cocoa-900 p-10 text-cream-50 lg:col-span-5 lg:flex xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-cocoa-700/35 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-cocoa-600/25 blur-3xl"
        />

        <div className="relative z-10 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-cream-100 text-cocoa-900 shadow-sm">
            <Compass className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <p className="text-lg font-bold tracking-tight">Huella</p>
            <p className="text-xs text-cocoa-200">
              Seguimiento IoT de Mascotas · Grupo 5
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <h1 className="font-serif text-3xl font-bold leading-snug text-cream-50 xl:text-4xl">
            Cada paseo, siempre a la vista.
          </h1>
          <p className="text-sm leading-relaxed text-cocoa-200">
            Monitoreá la ubicación y el estado de batería de tus mascotas en
            tiempo real mediante collares LoRa y Ovenbird IoT Cloud.
          </p>

          <ul className="space-y-3 pt-2 text-sm text-cream-100">
            <li className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cocoa-800 text-cocoa-200">
                <MapPin className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>Mapa en vivo con estado de conexión y batería</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cocoa-800 text-cocoa-200">
                <Radio className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>Emparejamiento simple con Ovenbird Smart</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cocoa-800 text-cocoa-200">
                <Route className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>Historial de recorridos y totales diarios/semanales</span>
            </li>
          </ul>
        </div>

        <p className="relative z-10 text-xs text-cocoa-300">
          TP Final · Sistemas Distribuidos · Variante history-routes
        </p>
      </aside>

      {/* Columna del formulario */}
      <main className="flex flex-col items-center justify-center px-4 py-10 sm:px-8 lg:col-span-7">
        <div className="mb-6 flex items-center gap-3 lg:hidden">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-cocoa-800 text-cream-50 shadow-sm">
            <Compass className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-base font-bold text-cocoa-900">Huella</p>
            <p className="text-xs text-cocoa-500">Seguimiento IoT · Grupo 5</p>
          </div>
        </div>

        <div className="w-full max-w-md rounded-2xl border border-cream-300 bg-white p-6 shadow-warm-lg sm:p-8">
          {MOCK_MODE && (
            <div className="mb-5 rounded-xl border border-cocoa-200 bg-cream-100 px-3.5 py-2.5 text-xs text-cocoa-800">
              <p className="font-semibold text-cocoa-900">Modo mock activo</p>
              <p className="mt-0.5 text-cocoa-600">
                Ingresá con cualquier correo y contraseña (ej.{' '}
                <code className="rounded bg-cream-200 px-1 text-cocoa-900">
                  lucas@mail.com
                </code>{' '}
                /{' '}
                <code className="rounded bg-cream-200 px-1 text-cocoa-900">
                  password123
                </code>
                ) o creá una cuenta nueva.
              </p>
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
