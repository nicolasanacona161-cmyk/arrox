"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { loginSchema } from "@arrox/shared";
import { PasswordInput } from "@/components/password-input";
import { Field, Notice, SubmitButton } from "@/components/ui";
import { ApiError, api, errorMessage, safeNext } from "@/lib/api";
import { validate } from "@/lib/forms";
import { announceSessionChange } from "@/lib/session";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const v = validate(loginSchema, { email: fd.get("email"), password: fd.get("password") });
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    setFormError(null);
    setLoading(true);
    try {
      const me = await api.login(v.data);
      announceSessionChange();
      const fallback = me.user.role === "ADMIN" ? "/admin" : "/panel";
      router.replace(safeNext(params.get("next"), fallback));
      router.refresh();
    } catch (err) {
      setFormError(
        err instanceof ApiError && err.status === 401
          ? "El correo o la contraseña no coinciden."
          : errorMessage(err),
      );
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-8 space-y-5">
      {formError && <Notice tone="error">{formError}</Notice>}
      <Field id="email" label="Correo electrónico" error={errors.email}>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          className="campo"
          aria-invalid={!!errors.email}
          aria-describedby={errors.email ? "email-error" : undefined}
        />
      </Field>
      <Field id="password" label="Contraseña" error={errors.password}>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="current-password"
          aria-invalid={!!errors.password}
          aria-describedby={errors.password ? "password-error" : undefined}
        />
      </Field>
      <div className="flex justify-end">
        <Link href="/recuperar" className="enlace py-2 text-[0.95rem]">
          Olvidé mi contraseña
        </Link>
      </div>
      <SubmitButton loading={loading} className="w-full min-h-14 text-lg">
        Ingresar
      </SubmitButton>
      <p className="text-center text-tinta-2">
        ¿No tienes cuenta?{" "}
        <Link href="/registro" className="enlace">
          Prueba 7 días gratis
        </Link>
      </p>
    </form>
  );
}
