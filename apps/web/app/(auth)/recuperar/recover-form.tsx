"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { forgotPasswordSchema } from "@arrox/shared";
import { Field, Notice, SubmitButton } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { validate } from "@/lib/forms";

export function RecoverForm() {
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const v = validate(forgotPasswordSchema, { email: fd.get("email") });
    if (!v.ok) {
      setError(v.errors.email);
      return;
    }
    setError(undefined);
    setFormError(null);
    setLoading(true);
    try {
      await api.forgotPassword(v.data.email);
      setSent(true);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <h1 className="text-4xl">Recupera tu contraseña</h1>
      {sent ? (
        <div className="mt-8 space-y-6">
          <Notice tone="exito" title="Revisa tu correo">
            Si el correo está registrado, te enviamos un enlace para crear una contraseña nueva. El enlace sirve por 1
            hora. Mira también en la carpeta de spam.
          </Notice>
          <Link href="/ingresar" className="btn btn-borde w-full">
            Volver a ingresar
          </Link>
        </div>
      ) : (
        <>
          <p className="mt-2 text-tinta-2">Escribe el correo con el que te registraste y te mandamos un enlace.</p>
          <form onSubmit={onSubmit} noValidate className="mt-8 space-y-5">
            {formError && <Notice tone="error">{formError}</Notice>}
            <Field id="email" label="Correo electrónico" error={error}>
              <input
                id="email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                className="campo"
                aria-invalid={!!error}
                aria-describedby={error ? "email-error" : undefined}
              />
            </Field>
            <SubmitButton loading={loading} className="w-full min-h-14 text-lg">
              Enviarme el enlace
            </SubmitButton>
            <p className="text-center">
              <Link href="/ingresar" className="enlace">
                Volver a ingresar
              </Link>
            </p>
          </form>
        </>
      )}
    </>
  );
}
