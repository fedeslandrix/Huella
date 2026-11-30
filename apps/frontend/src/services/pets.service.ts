import { bffFetch } from './http';
import { DEFAULT_PAGE_LIMIT } from '@/lib/config';
import type {
  PaginatedResponse,
  Pet,
  PetCreateInput,
  PetUpdateInput,
} from '@/lib/types';

export function fetchPets(
  page = 1,
  limit = DEFAULT_PAGE_LIMIT,
): Promise<PaginatedResponse<Pet>> {
  return bffFetch<PaginatedResponse<Pet>>('/pets', {
    query: { page, limit },
  });
}

export function fetchPet(petId: string): Promise<Pet> {
  return bffFetch<Pet>(`/pets/${encodeURIComponent(petId)}`);
}

export function createPet(input: PetCreateInput): Promise<Pet> {
  const payload: PetCreateInput = {
    name: input.name.trim(),
    species: input.species,
  };
  if (input.breed?.trim()) payload.breed = input.breed.trim();
  if (input.birthDate?.trim()) payload.birthDate = input.birthDate.trim();

  return bffFetch<Pet>('/pets', {
    method: 'POST',
    body: payload,
  });
}

export function updatePet(petId: string, input: PetUpdateInput): Promise<Pet> {
  const payload: Record<string, string | null> = {};
  if (input.name !== undefined) payload.name = input.name.trim();
  if (input.species !== undefined) payload.species = input.species;
  if (input.breed !== undefined) {
    payload.breed = input.breed?.trim() ? input.breed.trim() : null;
  }
  if (input.birthDate !== undefined) {
    payload.birthDate = input.birthDate?.trim() ? input.birthDate.trim() : null;
  }

  return bffFetch<Pet>(`/pets/${encodeURIComponent(petId)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export function deletePet(petId: string): Promise<void> {
  return bffFetch<void>(`/pets/${encodeURIComponent(petId)}`, {
    method: 'DELETE',
  });
}

