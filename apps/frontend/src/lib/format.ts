import { DEFAULT_TIMEZONE, DEFAULT_TRIPS_DAYS } from './config';
import type { StatsGroup } from './types';

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '0 m';
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(2).replace('.', ',')} km`;
}

export function formatDistanceKm(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '0,00 km';
  return `${(meters / 1000).toFixed(2).replace('.', ',')} km`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0 min';

  const totalMinutes = Math.floor(seconds / 60);
  if (totalMinutes < 1) {
    return `${Math.round(seconds)} s`;
  }

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `${minutes} min`;
  }

  if (minutes === 0) {
    return `${hours} h`;
  }

  return `${hours} h ${minutes} min`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatDateOnly(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';

  // Formato YYYY-MM-DD (sin corrimiento de zona horaria)
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (dateOnlyMatch) {
    const [, year, month, day] = dateOnlyMatch;
    return `${day}/${month}/${year}`;
  }

  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function formatRelativeTime(iso: string | null | undefined, nowMs = Date.now()): string {
  if (!iso) return 'Sin registro';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Sin registro';

  const diffSeconds = Math.max(0, Math.floor((nowMs - date.getTime()) / 1000));
  if (diffSeconds < 60) return 'hace unos segundos';

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `hace ${diffMinutes} min`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `hace ${diffHours} h`;
  }

  const diffDays = Math.floor(diffHours / 24);
  return `hace ${diffDays} ${diffDays === 1 ? 'día' : 'días'}`;
}

export function formatSpecies(species: string): string {
  switch (species) {
    case 'dog':
      return 'Perro';
    case 'cat':
      return 'Gato';
    case 'other':
      return 'Otro';
    default:
      return species;
  }
}

export function getBrowserTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz || DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDefaultTripsRange(now = new Date()): { from: string; to: string } {
  const fromDate = new Date(now.getTime() - DEFAULT_TRIPS_DAYS * 24 * 60 * 60 * 1000);
  return {
    from: fromDate.toISOString(),
    to: now.toISOString(),
  };
}

export function getDefaultStatsRange(
  group: StatsGroup,
  now = new Date(),
): { from: string; to: string } {
  const days = group === 'week' ? 28 : 7;
  const fromDate = new Date(now.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
  return {
    from: toDateInputValue(fromDate),
    to: toDateInputValue(now),
  };
}

