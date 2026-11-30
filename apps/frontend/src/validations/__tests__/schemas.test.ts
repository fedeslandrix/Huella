import { describe, expect, it } from 'vitest';
import {
  loginSchema,
  registerSchema,
  zodToFormikValidate,
} from '../auth.schema';
import { petFormSchema } from '../pet.schema';

describe('validaciones Zod + Formik', () => {
  it('valida formulario de login', () => {
    const validate = zodToFormikValidate(loginSchema);
    expect(validate({ email: 'invalido', password: '' })).toEqual({
      email: 'Ingresá un correo electrónico válido.',
      password: 'Ingresá tu contraseña.',
    });
    expect(validate({ email: 'lucas@mail.com', password: 'secret' })).toEqual({});
  });

  it('exige contraseña de al menos 8 caracteres en registro', () => {
    const validate = zodToFormikValidate(registerSchema);
    const errors = validate({
      name: '',
      email: 'lucas@mail.com',
      password: '123',
    });
    expect(errors.name).toBeDefined();
    expect(errors.password).toContain('8 caracteres');
    expect(
      validate({
        name: 'Lucas',
        email: 'lucas@mail.com',
        password: 'password123',
      }),
    ).toEqual({});
  });

  it('valida campos obligatorios y opcionales de mascota', () => {
    const validate = zodToFormikValidate(petFormSchema);
    expect(
      validate({ name: '', species: 'dog', breed: '', birthDate: '' }).name,
    ).toBeDefined();
    expect(
      validate({
        name: 'Luna',
        species: 'dog',
        breed: 'Labrador',
        birthDate: '2021-03-14',
      }),
    ).toEqual({});
    expect(
      validate({
        name: 'Luna',
        species: 'cat',
        breed: '',
        birthDate: '14/03/2021',
      }).birthDate,
    ).toBeDefined();
  });
});

