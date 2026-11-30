'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useFormik } from 'formik';
import { useRegister } from '@/hooks/useAuth';
import {
  registerSchema,
  zodToFormikValidate,
  type RegisterFormValues,
} from '@/validations/auth.schema';
import { extractFieldErrors, translateError } from '@/lib/errors';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';

export default function RegisterPage() {
  const router = useRouter();
  const registerMutation = useRegister();

  const formik = useFormik<RegisterFormValues>({
    initialValues: {
      name: '',
      email: '',
      password: '',
    },
    validate: zodToFormikValidate(registerSchema),
    onSubmit: async (values, helpers) => {
      try {
        await registerMutation.mutateAsync(values);
        router.replace('/mascotas');
        router.refresh();
      } catch (error) {
        const fieldErrors = extractFieldErrors(error);
        if (Object.keys(fieldErrors).length > 0) {
          helpers.setErrors(fieldErrors);
        }
      }
    },
  });

  return (
    <div>
      <h2 className="text-xl font-bold text-cocoa-900">Crear cuenta</h2>
      <p className="mt-1 text-sm text-cocoa-600">
        Registrate para empezar a monitorear tus mascotas.
      </p>

      {registerMutation.isError && (
        <Alert
          tone="error"
          message={translateError(registerMutation.error)}
          className="mt-4"
        />
      )}

      <form onSubmit={formik.handleSubmit} noValidate className="mt-5 space-y-4">
        <div>
          <label
            htmlFor="name"
            className="block text-sm font-medium text-cocoa-800"
          >
            Nombre
          </label>
          <input
            id="name"
            aria-invalid={Boolean(formik.touched.name && formik.errors.name)}
            aria-describedby={formik.touched.name && formik.errors.name ? 'name-error' : undefined}
            name="name"
            type="text"
            autoComplete="name"
            value={formik.values.name}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
            className={`mt-1 block w-full rounded-xl border px-3.5 py-2.5 text-sm text-cocoa-900 shadow-sm focus:outline-none focus:ring-2 ${
              formik.touched.name && formik.errors.name
                ? 'border-[#B83B28] focus:border-[#B83B28] focus:ring-[#E7C2BB]'
                : 'border-cocoa-200 bg-cream-50/40 focus:border-cocoa-600 focus:bg-white focus:ring-cocoa-200'
            }`}
            placeholder="Tu nombre"
          />
          {formik.touched.name && formik.errors.name && (
            <p id="name-error" role="alert" className="mt-1 text-xs text-[#B83B28]">{formik.errors.name}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="email"
            className="block text-sm font-medium text-cocoa-800"
          >
            Correo electrónico
          </label>
          <input
            id="email"
            aria-invalid={Boolean(formik.touched.email && formik.errors.email)}
            aria-describedby={formik.touched.email && formik.errors.email ? 'email-error' : undefined}
            name="email"
            type="email"
            autoComplete="email"
            value={formik.values.email}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
            className={`mt-1 block w-full rounded-xl border px-3.5 py-2.5 text-sm text-cocoa-900 shadow-sm focus:outline-none focus:ring-2 ${
              formik.touched.email && formik.errors.email
                ? 'border-[#B83B28] focus:border-[#B83B28] focus:ring-[#E7C2BB]'
                : 'border-cocoa-200 bg-cream-50/40 focus:border-cocoa-600 focus:bg-white focus:ring-cocoa-200'
            }`}
            placeholder="nombre@correo.com"
          />
          {formik.touched.email && formik.errors.email && (
            <p id="email-error" role="alert" className="mt-1 text-xs text-[#B83B28]">{formik.errors.email}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="password"
            className="block text-sm font-medium text-cocoa-800"
          >
            Contraseña
          </label>
          <input
            id="password"
            aria-invalid={Boolean(formik.touched.password && formik.errors.password)}
            aria-describedby={formik.touched.password && formik.errors.password ? 'password-error' : undefined}
            name="password"
            type="password"
            autoComplete="new-password"
            value={formik.values.password}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
            className={`mt-1 block w-full rounded-xl border px-3.5 py-2.5 text-sm text-cocoa-900 shadow-sm focus:outline-none focus:ring-2 ${
              formik.touched.password && formik.errors.password
                ? 'border-[#B83B28] focus:border-[#B83B28] focus:ring-[#E7C2BB]'
                : 'border-cocoa-200 bg-cream-50/40 focus:border-cocoa-600 focus:bg-white focus:ring-cocoa-200'
            }`}
            placeholder="Mínimo 8 caracteres"
          />
          {formik.touched.password && formik.errors.password ? (
            <p id="password-error" role="alert" className="mt-1 text-xs text-[#B83B28]">
              {formik.errors.password}
            </p>
          ) : (
            <p className="mt-1 text-xs text-cocoa-500">
              Debe tener al menos 8 caracteres.
            </p>
          )}
        </div>

        <Button
          type="submit"
          loading={registerMutation.isPending}
          className="w-full py-2.5"
        >
          Crear cuenta
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-cocoa-600">
        ¿Ya tenés cuenta?{' '}
        <Link
          href="/login"
          className="font-semibold text-cocoa-800 hover:text-cocoa-950 hover:underline"
        >
          Iniciá sesión
        </Link>
      </p>
    </div>
  );
}
