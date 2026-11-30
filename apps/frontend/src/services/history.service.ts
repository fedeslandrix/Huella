import { bffFetch } from './http';
import { DEFAULT_PAGE_LIMIT, DEFAULT_TIMEZONE } from '@/lib/config';
import type {
  PaginatedResponse,
  StatsGroup,
  TripDetail,
  TripStatsResponse,
  TripSummary,
} from '@/lib/types';

export interface TripsFilters {
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface TripStatsFilters {
  group: StatsGroup;
  from?: string;
  to?: string;
  tz?: string;
}

export function fetchTrips(
  petId: string,
  filters: TripsFilters = {},
): Promise<PaginatedResponse<TripSummary>> {
  return bffFetch<PaginatedResponse<TripSummary>>(
    `/pets/${encodeURIComponent(petId)}/trips`,
    {
      query: {
        from: filters.from,
        to: filters.to,
        page: filters.page ?? 1,
        limit: filters.limit ?? DEFAULT_PAGE_LIMIT,
      },
    },
  );
}

export function fetchTrip(petId: string, tripId: string): Promise<TripDetail> {
  return bffFetch<TripDetail>(
    `/pets/${encodeURIComponent(petId)}/trips/${encodeURIComponent(tripId)}`,
  );
}

export function fetchTripStats(
  petId: string,
  filters: TripStatsFilters,
): Promise<TripStatsResponse> {
  return bffFetch<TripStatsResponse>(`/pets/${encodeURIComponent(petId)}/stats`, {
    query: {
      group: filters.group,
      from: filters.from,
      to: filters.to,
      tz: filters.tz || DEFAULT_TIMEZONE,
    },
  });
}

