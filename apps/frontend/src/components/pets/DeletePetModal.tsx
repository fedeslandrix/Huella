'use client';

import { translateError } from '@/lib/errors';
import type { Pet } from '@/lib/types';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

interface DeletePetModalProps {
  open: boolean;
  pet: Pet | null;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  isDeleting: boolean;
  error: unknown;
}

export function DeletePetModal({
  open,
  pet,
  onClose,
  onConfirm,
  isDeleting,
  error,
}: DeletePetModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Eliminar mascota"
      description="Esta acción eliminará la mascota de tu cuenta."
      maxWidthClass="max-w-md"
    >
      {Boolean(error) && (
        <Alert tone="error" message={translateError(error)} className="mb-4" />
      )}

      <p className="text-sm text-cocoa-700">
        ¿Confirmás que querés eliminar a{' '}
        <strong className="font-semibold text-cocoa-900">{pet?.name}</strong>?
        {pet?.deviceId
          ? ' El collar vinculado se desvinculará automáticamente.'
          : ''}
      </p>

      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={isDeleting}>
          Cancelar
        </Button>
        <Button variant="danger" loading={isDeleting} onClick={onConfirm}>
          Eliminar
        </Button>
      </div>
    </Modal>
  );
}

