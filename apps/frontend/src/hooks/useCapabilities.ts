'use client';

import { useQuery } from '@tanstack/react-query';
import { HISTORY_ROUTES_VARIANT } from '@/lib/config';
import { fetchCapabilities } from '@/services/auth.service';

export const capabilitiesKeys = {
  all: ['capabilities'] as const,
};

export function useCapabilities() {
  const query = useQuery({
    queryKey: capabilitiesKeys.all,
    queryFn: fetchCapabilities,
    staleTime: 60_000,
  });

  const variants = query.data?.variants ?? [];
  const hasHistoryRoutes = variants.includes(HISTORY_ROUTES_VARIANT);

  return {
    ...query,
    variants,
    hasHistoryRoutes,
  };
}

