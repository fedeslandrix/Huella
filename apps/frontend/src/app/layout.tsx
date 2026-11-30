import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import 'leaflet/dist/leaflet.css';
import '@ovenbird/react/style.css';
import { Providers } from '@/providers';
import './globals.css';

export const metadata: Metadata = {
  title: 'Huella — Seguimiento IoT de Mascotas (Grupo 5)',
  description:
    'Portal del cliente para administrar mascotas, vincular collares Ovenbird, ver ubicación en vivo y consultar historial de recorridos.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body className="min-h-screen bg-cream-100 font-sans text-cocoa-900">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
