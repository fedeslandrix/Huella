'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  Link2,
  Pencil,
  Route,
  Trash2,
  Unlink,
} from 'lucide-react';
import { useCapabilities } from '@/hooks/useCapabilities';
import { useDevices } from '@/hooks/useDevices';
import { usePet, usePets } from '@/hooks/usePets';
import type { PetFormValues } from '@/validations/pet.schema';
import { isApiErrorStatus, translateError } from '@/lib/errors';
import { formatDateOnly, formatSpecies } from '@/lib/format';
import { useToast } from '@/providers';
import { PairingModal } from '@/components/devices/PairingModal';
import { LivePetsMap } from '@/components/maps/LivePetsMap';
import { DeletePetModal } from '@/components/pets/DeletePetModal';
import { PetFormModal } from '@/components/pets/PetFormModal';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';

export default function PetDetailPage() {
  const params = useParams<{ petId: string }>();
  const router = useRouter();
  const { notify } = useToast();
  const petId = params.petId;

  const petQuery = usePet(petId);
  const { updatePet, deletePet } = usePets();
  const { unlinkDevice } = useDevices({ enabled: false });
  const capabilities = useCapabilities();

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pairingOpen, setPairingOpen] = useState(false);
  const [unlinkOpen, setUnlinkOpen] = useState(false);

  const pet = petQuery.data;

  const handleUpdate = async (values: PetFormValues) => {
    if (!pet) return;
    await updatePet.mutateAsync({
      petId: pet.id,
      input: {
        name: values.name,
        species: values.species,
        breed: values.breed || null,
        birthDate: values.birthDate || null,
      },
    });
    notify('Datos de la mascota actualizados.', 'success');
  };

  const handleDelete = async () => {
    if (!pet) return;
    await deletePet.mutateAsync(pet.id);
    notify(`Se eliminó a ${pet.name}.`, 'success');
    router.replace('/mascotas');
  };

  const handleUnlink = async () => {
    if (!pet) return;
    await unlinkDevice.mutateAsync(pet.id);
    setUnlinkOpen(false);
    notify(`Collar desvinculado de ${pet.name}.`, 'success');
  };

  if (petQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-44" />
        <Skeleton className="h-80" />
      </div>
    );
  }

  if (petQuery.isError) {
    const isNotFound = isApiErrorStatus(petQuery.error, 404);
    return (
      <div className="space-y-4">
        <Link
          href="/mascotas"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-cocoa-600 hover:text-cocoa-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a Mis mascotas
        </Link>
        <Alert
          tone="error"
          title={
            isNotFound ? 'Mascota no encontrada' : 'Error al cargar la mascota'
          }
          message={translateError(petQuery.error)}
          onRetry={isNotFound ? undefined : () => petQuery.refetch()}
        />
      </div>
    );
  }

  if (!pet) return null;

  return (
    <div className="space-y-6">
      <Link
        href="/mascotas"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-cocoa-600 hover:text-cocoa-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Volver a Mis mascotas
      </Link>

      {/* Encabezado y datos básicos */}
      <section className="rounded-2xl border border-cream-300 bg-white p-6 shadow-warm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold text-cocoa-900">{pet.name}</h1>
              <span className="rounded-full bg-cream-200 px-3 py-0.5 text-xs font-semibold text-cocoa-800">
                {formatSpecies(pet.species)}
              </span>
            </div>

            <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-cocoa-600">
              <div>
                <dt className="inline text-cocoa-400">Raza: </dt>
                <dd className="inline font-medium text-cocoa-800">
                  {pet.breed || 'No especificada'}
                </dd>
              </div>
              <div className="flex items-center gap-1">
                <Calendar
                  className="h-4 w-4 text-cocoa-600"
                  aria-hidden="true"
                />
                <dt className="text-cocoa-400">Nacimiento: </dt>
                <dd className="font-medium text-cocoa-800">
                  {pet.birthDate
                    ? formatDateOnly(pet.birthDate)
                    : 'No especificada'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setEditOpen(true)}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Editar
            </Button>

            {pet.deviceId ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setUnlinkOpen(true)}
              >
                <Unlink className="h-4 w-4" aria-hidden="true" />
                Desvincular collar
              </Button>
            ) : (
              <Button size="sm" onClick={() => setPairingOpen(true)}>
                <Link2 className="h-4 w-4" aria-hidden="true" />
                Vincular collar
              </Button>
            )}

            <Button
              variant="danger"
              size="sm"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Eliminar
            </Button>
          </div>
        </div>

        {/* Variante Grupo 5: solo visible si capabilities anuncia history-routes */}
        {capabilities.hasHistoryRoutes && (
          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-cream-200 pt-5">
            <span className="text-xs font-bold uppercase tracking-wider text-cocoa-400">
              Historial de recorridos
            </span>
            <Link
              href={`/mascotas/${encodeURIComponent(pet.id)}/recorridos`}
              className="inline-flex items-center gap-2 rounded-xl border border-cocoa-200 bg-cream-100 px-3.5 py-2 text-sm font-medium text-cocoa-900 transition-colors hover:bg-cream-200"
            >
              <Route className="h-4 w-4 text-cocoa-700" aria-hidden="true" />
              Recorridos
            </Link>
            <Link
              href={`/mascotas/${encodeURIComponent(pet.id)}/estadisticas`}
              className="inline-flex items-center gap-2 rounded-xl border border-cocoa-200 bg-white px-3.5 py-2 text-sm font-medium text-cocoa-800 transition-colors hover:bg-cream-100"
            >
              <BarChart3
                className="h-4 w-4 text-cocoa-700"
                aria-hidden="true"
              />
              Estadísticas
            </Link>
          </div>
        )}
      </section>

      {/* Estado del collar y mapa en vivo */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-cocoa-900">
          Ubicación y estado en vivo
        </h2>

        {pet.deviceId ? (
          <LivePetsMap
            pets={[pet]}
            selectedPet={pet}
            height={380}
            showSelectedStatus
          />
        ) : (
          <EmptyState
            icon={<Link2 className="h-6 w-6" />}
            title="Esta mascota no tiene un collar vinculado"
            description="Vinculá un collar usando el código de emparejamiento en Ovenbird Smart para consultar su ubicación, conexión y batería en vivo."
            action={
              <Button onClick={() => setPairingOpen(true)}>
                <Link2 className="h-4 w-4" aria-hidden="true" />
                Vincular collar
              </Button>
            }
          />
        )}
      </section>

      <PetFormModal
        open={editOpen}
        pet={pet}
        onClose={() => {
          setEditOpen(false);
          updatePet.reset();
        }}
        onSubmit={handleUpdate}
        isSubmitting={updatePet.isPending}
        submitError={updatePet.error}
      />

      <DeletePetModal
        open={deleteOpen}
        pet={pet}
        onClose={() => {
          setDeleteOpen(false);
          deletePet.reset();
        }}
        onConfirm={handleDelete}
        isDeleting={deletePet.isPending}
        error={deletePet.error}
      />

      <PairingModal
        open={pairingOpen}
        pet={pet}
        onClose={() => setPairingOpen(false)}
        onLinked={() => {
          notify(`Collar vinculado correctamente a ${pet.name}.`, 'success');
        }}
      />

      <Modal
        open={unlinkOpen}
        onClose={() => {
          setUnlinkOpen(false);
          unlinkDevice.reset();
        }}
        title="Desvincular collar"
        description="El dispositivo quedará libre para vincularlo a otra mascota."
        maxWidthClass="max-w-md"
      >
        {unlinkDevice.isError && (
          <Alert
            tone="error"
            message={translateError(unlinkDevice.error)}
            className="mb-4"
          />
        )}
        <p className="text-sm text-cocoa-700">
          ¿Querés desvincular el collar{' '}
          <code className="rounded bg-cream-100 px-1.5 py-0.5 text-xs text-cocoa-900">
            {pet.deviceId}
          </code>{' '}
          de <strong>{pet.name}</strong>?
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => setUnlinkOpen(false)}
            disabled={unlinkDevice.isPending}
          >
            Cancelar
          </Button>
          <Button
            variant="danger"
            loading={unlinkDevice.isPending}
            onClick={handleUnlink}
          >
            Desvincular
          </Button>
        </div>
      </Modal>
    </div>
  );
}
