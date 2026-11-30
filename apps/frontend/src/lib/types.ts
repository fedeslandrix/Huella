export interface AuthToken {
  accessToken: string;
  tokenType: 'Bearer' | string;
  expiresIn: number;
}

export interface AuthSessionResponse {
  authenticated: boolean;
  expiresIn?: number;
}

export interface User {
  id: string;
  email: string;
  name: string;
  phone?: string | null;
}

export type PetSpecies = 'dog' | 'cat' | 'other';

export interface Pet {
  id: string;
  name: string;
  species: PetSpecies | string;
  breed?: string | null;
  birthDate?: string | null;
  deviceId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PetCreateInput {
  name: string;
  species: PetSpecies;
  breed?: string;
  birthDate?: string;
}

export interface PetUpdateInput {
  name?: string;
  species?: PetSpecies;
  breed?: string | null;
  birthDate?: string | null;
}

export interface Device {
  deviceId: string;
  name: string;
  productId: string;
  online: boolean;
  lastSeenAt: string | null;
  petId: string | null;
}

export interface PairingCodeResponse {
  code: string;
  expiresAt: string;
}

export interface EmbedTokenResponse {
  token: string;
  expiresAt?: string;
}

export interface CapabilitiesResponse {
  apiVersion: string;
  variants: string[];
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

/**
 * El contrato del PDF muestra { data: Device[] } y la spec completa agrega meta opcional.
 */
export interface DevicesResponse {
  data: Device[];
  meta?: PaginationMeta;
}

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface TripPoint {
  ts: string;
  lat: number;
  lon: number;
}

export type TripStatus = 'open' | 'closed';

export interface TripSummary {
  id: string;
  status: TripStatus;
  startedAt: string;
  endedAt: string | null;
  durationS: number;
  distanceM: number;
  pointCount: number;
  start: GeoPoint | null;
  end: GeoPoint | null;
}

export interface TripDetail {
  id: string;
  status: TripStatus;
  startedAt: string;
  endedAt: string | null;
  durationS: number;
  distanceM: number;
  points: TripPoint[];
}

export type StatsGroup = 'day' | 'week';

export interface TripStatItem {
  periodStart: string;
  tripCount: number;
  distanceM: number;
  durationS: number;
}

export interface TripStatsResponse {
  group: StatsGroup;
  timezone: string;
  data: TripStatItem[];
}

export interface ProblemFieldError {
  field: string;
  message: string;
}

export interface ProblemDetail {
  type?: string;
  title?: string;
  status: number;
  detail?: string;
  code?: string;
  errors?: ProblemFieldError[];
}

