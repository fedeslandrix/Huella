'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useFormik } from 'formik';
import { useLogin } from '@/hooks/useAuth';
import {
  loginSchema,
  zodToFormikValidate,
  type LoginFormValues,
} from '@/validations/auth.schema';
import { extractFieldErrors, translateError } from '@/lib/errors';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';

export default function LoginPage() {
  const router = useRouter();
  const loginMutation = useLogin();

  const formik = useFormik<LoginFormValues>({
    initialValues: {
      email: '',
      password: '',
    },
    validate: zodToFormikValidate(loginSchema),
    onSubmit: async (values, helpers) => {
      try {
        await loginMutation.mutateAsync(values);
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
      <h2 className="text-xl font-bold text-cocoa-900">Iniciar sesión</h2>
      <p className="mt-1 text-sm text-cocoa-600">
        Ingresá con tu cuenta para administrar tus mascotas y ver sus collares.
      </p>

      {loginMutation.isError && (
        <Alert
          tone="error"
          message={translateError(loginMutation.error)}
          className="mt-4"
        />
      )}

      <form onSubmit={formik.handleSubmit} noValidate className="mt-5 space-y-4">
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
            autoComplete="current-password"
            value={formik.values.password}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
            className={`mt-1 block w-full rounded-xl border px-3.5 py-2.5 text-sm text-cocoa-900 shadow-sm focus:outline-none focus:ring-2 ${
              formik.touched.password && formik.errors.password
                ? 'border-[#B83B28] focus:border-[#B83B28] focus:ring-[#E7C2BB]'
                : 'border-cocoa-200 bg-cream-50/40 focus:border-cocoa-600 focus:bg-white focus:ring-cocoa-200'
            }`}
            placeholder="••••••••"
          />
          {formik.touched.password && formik.errors.password && (
            <p id="password-error" role="alert" className="mt-1 text-xs text-[#B83B28]">{formik.errors.password}</p>
          )}
        </div>

        <Button
          type="submit"
          loading={loginMutation.isPending}
          className="w-full py-2.5"
        >
          Ingresar
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-cocoa-600">
        ¿No tenés cuenta?{' '}
        <Link
          href="/registro"
          className="font-semibold text-cocoa-800 hover:text-cocoa-950 hover:underline"
        >
          Registrate
        </Link>
      </p>
    </div>
  );
}
