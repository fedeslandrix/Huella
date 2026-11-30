import { z } from 'zod';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const petFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'El nombre de la mascota es obligatorio.')
    .max(80, 'El nombre no puede superar los 80 caracteres.'),
  species: z.enum(['dog', 'cat', 'other'], {
    errorMap: () => ({ message: 'Seleccioná una especie válida.' }),
  }),
  breed: z
    .string()
    .trim()
    .max(80, 'La raza no puede superar los 80 caracteres.')
    .optional()
    .or(z.literal('')),
  birthDate: z
    .string()
    .trim()
    .refine((val) => val === '' || ISO_DATE_REGEX.test(val), {
      message: 'Usá el formato de fecha AAAA-MM-DD.',
    })
    .optional()
    .or(z.literal('')),
});

export type PetFormValues = z.infer<typeof petFormSchema>;

