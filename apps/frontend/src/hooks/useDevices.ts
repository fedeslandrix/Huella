'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { petKeys } from '@/hooks/usePets';
import type { PairingCodeResponse } from '@/lib/types';
import {
  createPairingCode,
  fetchDevices,
  linkDevice,
  unlinkDevice,
} from '@/services/devices.service';

export const deviceKeys = {
  all: ['devices'] as const,
};

interface UseDevicesOptions {
  enabled?: boolean;
  refetchInterval?: number | false;
}

export function useDevices(options: UseDevicesOptions = {}) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: deviceKeys.all,
    queryFn: fetchDevices,
    enabled: options.enabled ?? true,
    refetchInterval: options.refetchInterval ?? false,
  });

  const devices = useMemo(() => query.data?.data ?? [], [query.data]);
  const freeDevices = useMemo(
    () => devices.filter((device) => device.petId === null),
    [devices],
  );

  const linkMutation = useMutation({
    mutationFn: ({ petId, deviceId }: { petId: string; deviceId: string }) =>
      linkDevice(petId, deviceId),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: petKeys.all });
      queryClient.invalidateQueries({ queryKey: petKeys.detail(variables.petId) });
      queryClient.invalidateQueries({ queryKey: deviceKeys.all });
    },
  });

  const unlinkMutation = useMutation({
    mutationFn: (petId: string) => unlinkDevice(petId),
    onSuccess: (_data, petId) => {
      queryClient.invalidateQueries({ queryKey: petKeys.all });
      queryClient.invalidateQueries({ queryKey: petKeys.detail(petId) });
      queryClient.invalidateQueries({ queryKey: deviceKeys.all });
    },
  });

  return {
    ...query,
    devices,
    freeDevices,
    meta: query.data?.meta,
    linkDevice: linkMutation,
    unlinkDevice: unlinkMutation,
  };
}

export function usePairingCode() {
  const [pairing, setPairing] = useState<PairingCodeResponse | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const mutation = useMutation({
    mutationFn: createPairingCode,
    onSuccess: (data) => {
      setPairing(data);
      setNowMs(Date.now());
    },
  });

  const expiresAtMs = pairing ? new Date(pairing.expiresAt).getTime() : 0;
  const remainingSeconds = pairing
    ? Math.max(0, Math.ceil((expiresAtMs - nowMs) / 1000))
    : 0;
  const isExpired = Boolean(pairing) && remainingSeconds <= 0;
  const isActive = Boolean(pairing) && !isExpired;

  useEffect(() => {
    if (!isActive) return;
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [isActive]);

  const reset = () => {
    setPairing(null);
    mutation.reset();
  };

  return {
    pairing,
    remainingSeconds,
    isExpired,
    isActive,
    generate: mutation.mutate,
    generateAsync: mutation.mutateAsync,
    isPending: mutation.isPending,
    error: mutation.error,
    reset,
  };
}

