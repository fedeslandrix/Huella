'use client';

import Link from 'next/link';
import { ChevronRight, Link2, PawPrint, Radio } from 'lucide-react';
import { formatSpecies } from '@/lib/format';
import type { Pet } from '@/lib/types';
import { Button } from '@/components/ui/Button';

interface PetListItemProps {
  pet: Pet;
  selected: boolean;
  onSelect: (pet: Pet) => void;
  onPairClick: (pet: Pet) => void;
}

export function PetListItem({
  pet,
  selected,
  onSelect,
  onPairClick,
}: PetListItemProps) {
  const hasDevice = Boolean(pet.deviceId);

  return (
    <article
      className={`rounded-2xl border bg-white p-4 shadow-warm transition-all ${
        selected
          ? 'border-cocoa-600 ring-2 ring-cocoa-200'
          : 'border-cream-300 hover:border-cocoa-300'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={() => onSelect(pet)}
          className="flex flex-1 items-start gap-3 text-left"
        >
          <span
            className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              selected
                ? 'bg-cocoa-800 text-cream-50'
                : 'bg-cream-200 text-cocoa-700'
            }`}
          >
            <PawPrint className="h-5 w-5" aria-hidden="true" />
          </span>

          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base font-bold text-cocoa-900">
              {pet.name}
            </h3>
            <p className="text-xs text-cocoa-500">
              {formatSpecies(pet.species)}
              {pet.breed ? ` · ${pet.breed}` : ''}
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-xs">
              {hasDevice ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#E9F5EE] px-2.5 py-0.5 font-medium text-[#1F5636]">
                  <Radio className="h-3 w-3" aria-hidden="true" />
                  Collar vinculado
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-cream-200 px-2.5 py-0.5 font-medium text-cocoa-700">
                  Sin collar vinculado
                </span>
              )}
            </div>
          </div>
        </button>

        <Link
          href={`/mascotas/${encodeURIComponent(pet.id)}`}
          className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-cocoa-600 transition-colors hover:bg-cream-200 hover:text-cocoa-900"
        >
          Detalle
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {!hasDevice && (
        <div className="mt-3 border-t border-cream-200 pt-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onPairClick(pet)}
            className="w-full"
          >
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            Vincular collar
          </Button>
        </div>
      )}
    </article>
  );
}
