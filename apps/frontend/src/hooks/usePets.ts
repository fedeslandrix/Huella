'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_PAGE_LIMIT } from '@/lib/config';
import type { PetCreateInput, PetUpdateInput } from '@/lib/types';
import {
  createPet,
  deletePet,
  fetchPet,
  fetchPets,
  updatePet,
} from '@/services/pets.service';

export const petKeys = {
  all: ['pets'] as const,
  list: (page: number, limit: number) => ['pets', 'list', { page, limit }] as const,
  detail: (petId: string) => ['pets', 'detail', petId] as const,
};

export function usePets(page = 1, limit = DEFAULT_PAGE_LIMIT) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: petKeys.list(page, limit),
    queryFn: () => fetchPets(page, limit),
  });

  const createMutation = useMutation({
    mutationFn: (input: PetCreateInput) => createPet(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: petKeys.all });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ petId, input }: { petId: string; input: PetUpdateInput }) =>
      updatePet(petId, input),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: petKeys.all });
      queryClient.invalidateQueries({ queryKey: petKeys.detail(variables.petId) });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (petId: string) => deletePet(petId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: petKeys.all });
      queryClient.invalidateQueries({ queryKey: ['devices'] });
    },
  });

  return {
    ...query,
    pets: query.data?.data ?? [],
    meta: query.data?.meta,
    createPet: createMutation,
    updatePet: updateMutation,
    deletePet: deleteMutation,
  };
}

export function usePet(petId: string) {
  return useQuery({
    queryKey: petKeys.detail(petId),
    queryFn: () => fetchPet(petId),
    enabled: Boolean(petId),
  });
}

