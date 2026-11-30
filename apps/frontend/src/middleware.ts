import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/lib/config';

const AUTH_ROUTES = ['/login', '/registro'];
const PROTECTED_PREFIXES = ['/mascotas'];

/**
 * Middleware de conveniencia de navegación: comprueba presencia de la cookie
 * de sesión para redirigir rápido entre pantallas públicas y privadas.
 * La autorización real y verificación del JWT siempre las realiza NestJS.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSessionCookie = Boolean(request.cookies.get(SESSION_COOKIE_NAME)?.value);

  if (pathname === '/') {
    const target = hasSessionCookie ? '/mascotas' : '/login';
    return NextResponse.redirect(new URL(target, request.url));
  }

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  if (isProtected && !hasSessionCookie) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  const isAuthPage = AUTH_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
  if (isAuthPage && hasSessionCookie) {
    return NextResponse.redirect(new URL('/mascotas', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/login', '/registro', '/mascotas/:path*'],
};

