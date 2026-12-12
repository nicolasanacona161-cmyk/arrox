"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { resetPasswordSchema } from "@arrox/shared";
import { PasswordInput } from "@/components/password-input";
import { Field, Notice, SubmitButton } from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import { validate } from "@/lib/forms";

export function RestablecerContent() {
  return (
    <>
      <h1 className="text-4xl">Crea una contraseña nueva</h1>
      <Suspense fallback={null}>
        <ResetForm />
      </Suspense>
    </>
  );
}

function ResetForm() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  if (!token) {
    return (
      <div className="mt-8 space-y-6">
        <Notice tone="alerta" title="Falta el enlace">
          Abre esta página desde el enlace que te llegó al correo, o pide uno nuevo.
        </Notice>
        <Link href="/recuperar" className="btn btn-primario w-full">
          Pedir un enlace nuevo
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="mt-8 space-y-6">
        <Notice tone="exito" title="¡Listo!">
          Tu contraseña quedó cambiada. Por seguridad cerramos tus otras sesiones.
        </Notice>
        <Link href="/ingresar" className="btn btn-primario w-full">
          Ingresar ahora
        </Link>
      </div>
    );
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const password = String(fd.get("password") ?? "");
    const confirm = String(fd.get("confirm") ?? "");
    const v = validate(resetPasswordSchema, { token, password });
    const errs: Record<string, string> = v.ok ? {} : { ...v.errors };
    if (password !== confirm) errs.confirm = "Las contraseñas no coinciden";
    if (errs.token) {
      setFormError("El enlace no es válido. Pide uno nuevo.");
      return;
    }
    if (!v.ok || Object.keys(errs).length) {
      setErrors(errs);
      return;
    }
    setErrors({});
    setFormError(null);
    setLoading(true);
    try {
      await api.resetPassword(v.data.token, v.data.password);
      setDone(true);
    } catch (err) {
      setFormError(
        err instanceof ApiError && (err.status === 400 || err.status === 404)
          ? "El enlace venció o ya se usó. Pide uno nuevo desde «Olvidé mi contraseña»."
          : errorMessage(err),
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-8 space-y-5">
      {formError && (
        <Notice tone="error">
          {formError}{" "}
          <Link href="/recuperar" className="enlace">
            Pedir enlace
          </Link>
        </Notice>
      )}
      <Field
        id="password"
        label="Contraseña nueva"
        error={errors.password}
        hint="Mínimo 8 caracteres, con letras y números"
      >
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          aria-invalid={!!errors.password}
          aria-describedby={errors.password ? "password-error" : "password-hint"}
        />
      </Field>
      <Field id="confirm" label="Repite la contraseña" error={errors.confirm}>
        <PasswordInput
          id="confirm"
          name="confirm"
          autoComplete="new-password"
          aria-invalid={!!errors.confirm}
          aria-describedby={errors.confirm ? "confirm-error" : undefined}
        />
      </Field>
      <SubmitButton loading={loading} className="w-full min-h-14 text-lg">
        Guardar contraseña
      </SubmitButton>
    </form>
  );
}
