'use client';

import { useFormik } from 'formik';
import { zodToFormikValidate } from '@/validations/auth.schema';
import { petFormSchema, type PetFormValues } from '@/validations/pet.schema';
import { extractFieldErrors, translateError } from '@/lib/errors';
import type { Pet, PetSpecies } from '@/lib/types';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

interface PetFormModalProps {
  open: boolean;
  onClose: () => void;
  pet?: Pet | null;
  onSubmit: (values: PetFormValues) => Promise<void>;
  isSubmitting: boolean;
  submitError: unknown;
}

function normalizeSpecies(species?: string): PetSpecies {
  if (species === 'dog' || species === 'cat' || species === 'other') {
    return species;
  }
  return 'dog';
}

function normalizeBirthDate(birthDate?: string | null): string {
  if (!birthDate) return '';
  return birthDate.slice(0, 10);
}

export function PetFormModal({
  open,
  onClose,
  pet,
  onSubmit,
  isSubmitting,
  submitError,
}: PetFormModalProps) {
  const isEditing = Boolean(pet);

  const formik = useFormik<PetFormValues>({
    enableReinitialize: true,
    initialValues: {
      name: pet?.name ?? '',
      species: normalizeSpecies(pet?.species),
      breed: pet?.breed ?? '',
      birthDate: normalizeBirthDate(pet?.birthDate),
    },
    validate: zodToFormikValidate(petFormSchema),
    onSubmit: async (values, helpers) => {
      try {
        await onSubmit(values);
        helpers.resetForm();
        onClose();
      } catch (error) {
        const fieldErrors = extractFieldErrors(error);
        if (Object.keys(fieldErrors).length > 0) {
          helpers.setErrors(fieldErrors);
        }
      }
    },
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? 'Editar mascota' : 'Agregar mascota'}
      description={
        isEditing
          ? 'Actualizá los datos básicos de tu mascota.'
          : 'Cargá los datos de tu mascota para comenzar a seguirla.'
      }
    >
      {Boolean(submitError) && (
        <Alert
          tone="error"
          message={translateError(submitError)}
          className="mb-4"
        />
      )}

      <form onSubmit={formik.handleSubmit} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="pet-name"
            className="block text-sm font-medium text-cocoa-800"
          >
            Nombre *
          </label>
          <input
            id="pet-name"
            aria-invalid={Boolean(formik.touched.name && formik.errors.name)}
            aria-describedby={formik.touched.name && formik.errors.name ? 'pet-name-error' : undefined}
            name="name"
            type="text"
            value={formik.values.name}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
            className={`mt-1 block w-full rounded-xl border px-3.5 py-2.5 text-sm text-cocoa-900 shadow-sm focus:outline-none focus:ring-2 ${
              formik.touched.name && formik.errors.name
                ? 'border-[#B83B28] focus:border-[#B83B28] focus:ring-[#E7C2BB]'
                : 'border-cocoa-200 bg-cream-50/40 focus:border-cocoa-600 focus:bg-white focus:ring-cocoa-200'
            }`}
            placeholder="Ej. Luna"
          />
          {formik.touched.name && formik.errors.name && (
            <p id="pet-name-error" role="alert" className="mt-1 text-xs text-[#B83B28]">{formik.errors.name}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="pet-species"
            className="block text-sm font-medium text-cocoa-800"
          >
            Especie *
          </label>
          <select
            id="pet-species"
            aria-invalid={Boolean(formik.touched.species && formik.errors.species)}
            aria-describedby={formik.touched.species && formik.errors.species ? 'pet-species-error' : undefined}
            name="species"
            value={formik.values.species}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
            className={`mt-1 block w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-cocoa-900 shadow-sm focus:outline-none focus:ring-2 ${
              formik.touched.species && formik.errors.species
                ? 'border-[#B83B28] focus:border-[#B83B28] focus:ring-[#E7C2BB]'
                : 'border-cocoa-200 focus:border-cocoa-600 focus:ring-cocoa-200'
            }`}
          >
            <option value="dog">Perro</option>
            <option value="cat">Gato</option>
            <option value="other">Otro</option>
          </select>
          {formik.touched.species && formik.errors.species && (
            <p id="pet-species-error" role="alert" className="mt-1 text-xs text-[#B83B28]">
              {formik.errors.species}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="pet-breed"
            className="block text-sm font-medium text-cocoa-800"
          >
            Raza <span className="font-normal text-cocoa-400">(opcional)</span>
          </label>
          <input
            id="pet-breed"
            aria-invalid={Boolean(formik.touched.breed && formik.errors.breed)}
            aria-describedby={formik.touched.breed && formik.errors.breed ? 'pet-breed-error' : undefined}
            name="breed"
            type="text"
            value={formik.values.breed ?? ''}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
            className="mt-1 block w-full rounded-xl border border-cocoa-200 bg-cream-50/40 px-3.5 py-2.5 text-sm text-cocoa-900 shadow-sm focus:border-cocoa-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-cocoa-200"
            placeholder="Ej. Labrador"
          />
          {formik.touched.breed && formik.errors.breed && (
            <p id="pet-breed-error" role="alert" className="mt-1 text-xs text-[#B83B28]">{formik.errors.breed}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="pet-birthDate"
            className="block text-sm font-medium text-cocoa-800"
          >
            Fecha de nacimiento{' '}
            <span className="font-normal text-cocoa-400">(opcional)</span>
          </label>
          <input
            id="pet-birthDate"
            aria-invalid={Boolean(formik.touched.birthDate && formik.errors.birthDate)}
            aria-describedby={formik.touched.birthDate && formik.errors.birthDate ? 'pet-birthDate-error' : undefined}
            name="birthDate"
            type="date"
            value={formik.values.birthDate ?? ''}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
            className={`mt-1 block w-full rounded-xl border px-3.5 py-2.5 text-sm text-cocoa-900 shadow-sm focus:outline-none focus:ring-2 ${
              formik.touched.birthDate && formik.errors.birthDate
                ? 'border-[#B83B28] focus:border-[#B83B28] focus:ring-[#E7C2BB]'
                : 'border-cocoa-200 bg-cream-50/40 focus:border-cocoa-600 focus:bg-white focus:ring-cocoa-200'
            }`}
          />
          {formik.touched.birthDate && formik.errors.birthDate && (
            <p id="pet-birthDate-error" role="alert" className="mt-1 text-xs text-[#B83B28]">
              {formik.errors.birthDate}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-cream-200 pt-4">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {isEditing ? 'Guardar cambios' : 'Crear mascota'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
