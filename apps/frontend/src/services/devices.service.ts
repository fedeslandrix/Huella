import { bffFetch } from './http';
import { PAIRING_CODES_PATH } from '@/lib/config';
import type {
  DevicesResponse,
  EmbedTokenResponse,
  PairingCodeResponse,
  Pet,
} from '@/lib/types';

export function fetchDevices(): Promise<DevicesResponse> {
  return bffFetch<DevicesResponse>('/devices');
}

/**
 * Genera código de emparejamiento usando la ruta configurable (sección 11).
 * Se envía sin cuerpo para máxima compatibilidad con ambos documentos del contrato.
 */
export function createPairingCode(): Promise<PairingCodeResponse> {
  return bffFetch<PairingCodeResponse>(PAIRING_CODES_PATH, {
    method: 'POST',
  });
}

export function linkDevice(petId: string, deviceId: string): Promise<Pet> {
  return bffFetch<Pet>(`/pets/${encodeURIComponent(petId)}/device`, {
    method: 'PUT',
    body: { deviceId },
  });
}

export function unlinkDevice(petId: string): Promise<void> {
  return bffFetch<void>(`/pets/${encodeURIComponent(petId)}/device`, {
    method: 'DELETE',
  });
}

/**
 * Solicita el embed token temporal sin cuerpo (sección 5.2 y sección 11):
 * el backend limita el token a los dispositivos vinculados del usuario.
 */
export function requestEmbedToken(): Promise<EmbedTokenResponse> {
  return bffFetch<EmbedTokenResponse>('/embed-token', {
    method: 'POST',
  });
}

