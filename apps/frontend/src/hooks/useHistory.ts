'use client';

import { useQuery } from '@tanstack/react-query';
import {
  fetchTrip,
  fetchTrips,
  fetchTripStats,
  type TripsFilters,
  type TripStatsFilters,
} from '@/services/history.service';

export const historyKeys = {
  trips: (petId: string, filters: TripsFilters) =>
    ['history', 'trips', petId, filters] as const,
  trip: (petId: string, tripId: string) =>
    ['history', 'trip', petId, tripId] as const,
  stats: (petId: string, filters: TripStatsFilters) =>
    ['history', 'stats', petId, filters] as const,
};

export function useTrips(
  petId: string,
  filters: TripsFilters = {},
  enabled = true,
) {
  return useQuery({
    queryKey: historyKeys.trips(petId, filters),
    queryFn: () => fetchTrips(petId, filters),
    enabled: Boolean(petId) && enabled,
  });
}

export function useTrip(petId: string, tripId: string, enabled = true) {
  return useQuery({
    queryKey: historyKeys.trip(petId, tripId),
    queryFn: () => fetchTrip(petId, tripId),
    enabled: Boolean(petId) && Boolean(tripId) && enabled,
  });
}

export function useTripStats(
  petId: string,
  filters: TripStatsFilters,
  enabled = true,
) {
  return useQuery({
    queryKey: historyKeys.stats(petId, filters),
    queryFn: () => fetchTripStats(petId, filters),
    enabled: Boolean(petId) && enabled,
  });
}

