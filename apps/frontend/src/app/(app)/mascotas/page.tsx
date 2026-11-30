'use client';

import { useEffect, useMemo, useState } from 'react';
import { List, Map as MapIcon, PawPrint, Plus } from 'lucide-react';
import { usePets } from '@/hooks/usePets';
import type { PetFormValues } from '@/validations/pet.schema';
import { DEFAULT_PAGE_LIMIT } from '@/lib/config';
import { translateError } from '@/lib/errors';
import type { Pet } from '@/lib/types';
import { useToast } from '@/providers';
import { PairingModal } from '@/components/devices/PairingModal';
import { LivePetsMap } from '@/components/maps/LivePetsMap';
import { PetFormModal } from '@/components/pets/PetFormModal';
import { PetListItem } from '@/components/pets/PetListItem';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';

export default function MascotasPage() {
  const { notify } = useToast();
  const [page, setPage] = useState(1);
  const [selectedPetId, setSelectedPetId] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'list' | 'map'>('list');
  const [createOpen, setCreateOpen] = useState(false);
  const [pairingPet, setPairingPet] = useState<Pet | null>(null);

  const petsQuery = usePets(page, DEFAULT_PAGE_LIMIT);
  const { pets, meta } = petsQuery;

  const linkedCount = useMemo(
    () => pets.filter((p) => Boolean(p.deviceId)).length,
    [pets],
  );

  // Seleccionar automáticamente la primera mascota (priorizando una con collar)
  useEffect(() => {
    if (pets.length === 0) {
      setSelectedPetId(null);
      return;
    }
    const exists = pets.some((p) => p.id === selectedPetId);
    if (!exists) {
      const firstLinked = pets.find((p) => Boolean(p.deviceId));
      setSelectedPetId((firstLinked ?? pets[0]).id);
    }
  }, [pets, selectedPetId]);

  const selectedPet = useMemo(
    () => pets.find((p) => p.id === selectedPetId) ?? null,
    [pets, selectedPetId],
  );

  const handleCreatePet = async (values: PetFormValues) => {
    const created = await petsQuery.createPet.mutateAsync({
      name: values.name,
      species: values.species,
      breed: values.breed || undefined,
      birthDate: values.birthDate || undefined,
    });
    setSelectedPetId(created.id);
    notify(`Mascota "${created.name}" creada correctamente.`, 'success');
  };

  const handleSelectByDeviceId = (deviceId: string) => {
    const found = pets.find((p) => p.deviceId === deviceId);
    if (found) setSelectedPetId(found.id);
  };

  const handleStartPairingFromMap = () => {
    const candidate =
      selectedPet && !selectedPet.deviceId
        ? selectedPet
        : pets.find((p) => !p.deviceId) ?? pets[0] ?? null;
    if (candidate) {
      setPairingPet(candidate);
    } else {
      setCreateOpen(true);
    }
  };

  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;

  return (
    <div className="space-y-6">
      {/* Banner superior cálido estilo Huella */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-cream-300 bg-gradient-to-r from-white via-cream-50 to-cream-200/70 p-5 shadow-warm sm:flex-row sm:items-center sm:p-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-cocoa-500">
            Portal de seguimiento en tiempo real
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-cocoa-900">
            Mis mascotas
          </h1>
          <p className="mt-1 text-sm text-cocoa-600">
            {linkedCount} de {pets.length}{' '}
            {pets.length === 1
              ? 'mascota con seguimiento activo'
              : 'mascotas con seguimiento activo'}
            . Seleccioná una mascota para centrar el mapa.
          </p>
        </div>

        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Agregar mascota
        </Button>
      </section>

      {/* Selector móvil: prioriza la lista y permite alternar al mapa */}
      {pets.length > 0 && (
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-cream-300 bg-white p-1.5 shadow-warm lg:hidden">
          <button
            type="button"
            onClick={() => setMobileTab('list')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold transition-colors ${
              mobileTab === 'list'
                ? 'bg-cocoa-800 text-cream-50'
                : 'text-cocoa-600 hover:bg-cream-100'
            }`}
          >
            <List className="h-4 w-4" aria-hidden="true" />
            Mascotas ({pets.length})
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('map')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold transition-colors ${
              mobileTab === 'map'
                ? 'bg-cocoa-800 text-cream-50'
                : 'text-cocoa-600 hover:bg-cream-100'
            }`}
          >
            <MapIcon className="h-4 w-4" aria-hidden="true" />
            Mapa en vivo
          </button>
        </div>
      )}

      {petsQuery.isError && (
        <Alert
          tone="error"
          title="No pudimos cargar tus mascotas"
          message={translateError(petsQuery.error)}
          onRetry={() => petsQuery.refetch()}
        />
      )}

      {petsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-4">
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
          </div>
          <div className="lg:col-span-8">
            <Skeleton className="h-[460px]" />
          </div>
        </div>
      ) : pets.length === 0 ? (
        <EmptyState
          icon={<PawPrint className="h-6 w-6" />}
          title="Todavía no registraste ninguna mascota"
          description="Agregá tu primera mascota para poder vincularle un collar IoT y ver su ubicación en el mapa."
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Agregar mascota
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Columna de lista */}
          <section
            aria-label="Listado de mascotas"
            className={`space-y-3 lg:col-span-4 ${
              mobileTab === 'map' ? 'hidden lg:block' : 'block'
            }`}
          >
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-bold uppercase tracking-wider text-cocoa-500">
                Tus mascotas ({pets.length})
              </h2>
              <span className="text-xs text-cocoa-400">Tocá para centrar</span>
            </div>

            {pets.map((pet) => (
              <PetListItem
                key={pet.id}
                pet={pet}
                selected={pet.id === selectedPetId}
                onSelect={(clickedPet) => {
                  setSelectedPetId(clickedPet.id);
                }}
                onPairClick={(targetPet) => setPairingPet(targetPet)}
              />
            ))}

            {totalPages > 1 && (
              <div className="flex items-center justify-between rounded-2xl border border-cream-300 bg-white px-3.5 py-2.5 text-xs shadow-warm">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Anterior
                </Button>
                <span className="font-medium text-cocoa-600">
                  Página {page} de {totalPages}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Siguiente
                </Button>
              </div>
            )}
          </section>

          {/* Columna de mapa en vivo y estado */}
          <section
            aria-label="Mapa en vivo"
            className={`lg:col-span-8 ${
              mobileTab === 'list' ? 'hidden lg:block' : 'block'
            }`}
          >
            <LivePetsMap
              pets={pets}
              selectedPet={selectedPet}
              onSelectPetByDeviceId={handleSelectByDeviceId}
              onStartPairing={handleStartPairingFromMap}
            />
          </section>
        </div>
      )}

      <PetFormModal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          petsQuery.createPet.reset();
        }}
        onSubmit={handleCreatePet}
        isSubmitting={petsQuery.createPet.isPending}
        submitError={petsQuery.createPet.error}
      />

      <PairingModal
        open={Boolean(pairingPet)}
        pet={pairingPet}
        onClose={() => setPairingPet(null)}
        onLinked={(updated) => {
          setSelectedPetId(updated.id);
          notify(`Collar vinculado correctamente a ${updated.name}.`, 'success');
        }}
      />
    </div>
  );
}
