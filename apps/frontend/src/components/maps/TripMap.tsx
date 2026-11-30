'use client';

import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/Skeleton';
import type { TripMapProps } from './TripMapClient';

const DynamicTripMap = dynamic(() => import('./TripMapClient'), {
  ssr: false,
  loading: () => <Skeleton className="h-[440px] w-full rounded-2xl" />,
});

export function TripMap(props: TripMapProps) {
  return <DynamicTripMap {...props} />;
}

