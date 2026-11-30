import { describe, expect, it } from 'vitest';
import {
  formatDateOnly,
  formatDistance,
  formatDistanceKm,
  formatDuration,
  formatRelativeTime,
  formatSpecies,
  getDefaultStatsRange,
  getDefaultTripsRange,
} from '../format';

describe('utilidades de formato', () => {
  it('formatea distancias en metros y kilómetros', () => {
    expect(formatDistance(450)).toBe('450 m');
    expect(formatDistance(3120)).toBe('3,12 km');
    expect(formatDistanceKm(0)).toBe('0,00 km');
    expect(formatDistanceKm(5400)).toBe('5,40 km');
  });

  it('formatea duraciones en segundos, minutos y horas', () => {
    expect(formatDuration(0)).toBe('0 min');
    expect(formatDuration(45)).toBe('45 s');
    expect(formatDuration(2805)).toBe('46 min');
    expect(formatDuration(3600)).toBe('1 h');
    expect(formatDuration(4100)).toBe('1 h 8 min');
  });

  it('formatea fechas YYYY-MM-DD sin desplazamiento de zona horaria', () => {
    expect(formatDateOnly('2026-11-21')).toBe('21/11/2026');
    expect(formatDateOnly(null)).toBe('—');
  });

  it('formatea tiempo relativo para última vez visto', () => {
    const now = new Date('2026-11-23T15:00:00Z').getTime();
    expect(formatRelativeTime('2026-11-23T14:59:30Z', now)).toBe(
      'hace unos segundos',
    );
    expect(formatRelativeTime('2026-11-23T14:55:00Z', now)).toBe('hace 5 min');
    expect(formatRelativeTime('2026-11-23T12:00:00Z', now)).toBe('hace 3 h');
    expect(formatRelativeTime(null, now)).toBe('Sin registro');
  });

  it('traduce especies', () => {
    expect(formatSpecies('dog')).toBe('Perro');
    expect(formatSpecies('cat')).toBe('Gato');
    expect(formatSpecies('other')).toBe('Otro');
  });

  it('calcula rangos iniciales de 30 días para recorridos y 7/28 días para estadísticas', () => {
    const ref = new Date('2026-11-23T12:00:00Z');
    const tripsRange = getDefaultTripsRange(ref);
    expect(
      Math.round(
        (new Date(tripsRange.to).getTime() - new Date(tripsRange.from).getTime()) /
          (24 * 60 * 60 * 1000),
      ),
    ).toBe(30);

    const dayStats = getDefaultStatsRange('day', ref);
    expect(dayStats.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(dayStats.to).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const weekStats = getDefaultStatsRange('week', ref);
    expect(weekStats.from < dayStats.from).toBe(true);
  });
});

