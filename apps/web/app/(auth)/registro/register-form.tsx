"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { registerSchema } from "@arrox/shared";
import { PasswordInput } from "@/components/password-input";
import { Field, Notice, SubmitButton } from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import { apiFieldErrors, validate } from "@/lib/forms";
import { announceSessionChange } from "@/lib/session";

const desc = (id: string, err?: string, hint?: boolean) => (err ? `${id}-error` : hint ? `${id}-hint` : undefined);

export function RegisterForm() {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const v = validate(registerSchema, {
      name: fd.get("name"),
      businessName: fd.get("businessName"),
      email: fd.get("email"),
      phone: String(fd.get("phone") ?? "").replace(/\s|-/g, ""),
      city: fd.get("city"),
      password: fd.get("password"),
      acceptTerms: fd.get("acceptTerms") === "on",
    });
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    setFormError(null);
    setLoading(true);
    try {
      await api.register(v.data);
      announceSessionChange();
      router.replace("/panel?bienvenida=1");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setErrors({ email: "Ya existe una cuenta con este correo." });
        setFormError(null);
      } else {
        setErrors(apiFieldErrors(err));
        setFormError(errorMessage(err));
      }
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-8 space-y-5">
      {formError && <Notice tone="error">{formError}</Notice>}
      <Field id="name" label="Tu nombre" error={errors.name}>
        <input
          id="name"
          name="name"
          autoComplete="name"
          className="campo"
          aria-invalid={!!errors.name}
          aria-describedby={desc("name", errors.name)}
        />
      </Field>
      <Field id="businessName" label="Nombre de la tienda" error={errors.businessName}>
        <input
          id="businessName"
          name="businessName"
          autoComplete="organization"
          placeholder="Ej: Tienda Doña Rosa"
          className="campo"
          aria-invalid={!!errors.businessName}
          aria-describedby={desc("businessName", errors.businessName)}
        />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="phone" label="Celular" error={errors.phone} hint="10 dígitos, empieza por 3">
          <input
            id="phone"
            name="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder="3001234567"
            maxLength={12}
            className="campo num"
            aria-invalid={!!errors.phone}
            aria-describedby={desc("phone", errors.phone, true)}
          />
        </Field>
        <Field id="city" label="Ciudad o municipio" error={errors.city}>
          <input
            id="city"
            name="city"
            autoComplete="address-level2"
            className="campo"
            aria-invalid={!!errors.city}
            aria-describedby={desc("city", errors.city)}
          />
        </Field>
      </div>
      <Field id="email" label="Correo electrónico" error={errors.email}>
        <input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          className="campo"
          aria-invalid={!!errors.email}
          aria-describedby={desc("email", errors.email)}
        />
      </Field>
      <Field id="password" label="Contraseña" error={errors.password} hint="Mínimo 8 caracteres, con letras y números">
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          aria-invalid={!!errors.password}
          aria-describedby={desc("password", errors.password, true)}
        />
      </Field>

      <div>
        <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl p-1">
          <input
            type="checkbox"
            name="acceptTerms"
            className="mt-1 size-6 shrink-0 accent-[#1d4a2c]"
            aria-invalid={!!errors.acceptTerms}
            aria-describedby={errors.acceptTerms ? "acceptTerms-error" : undefined}
          />
          <span className="text-[0.98rem]">
            Acepto los{" "}
            <Link href="/terminos" target="_blank" className="enlace">
              términos y condiciones
            </Link>{" "}
            y autorizo el tratamiento de mis datos según la{" "}
            <Link href="/privacidad" target="_blank" className="enlace">
              política de datos
            </Link>
            .
          </span>
        </label>
        {errors.acceptTerms && (
          <p id="acceptTerms-error" className="mt-1 text-sm font-bold text-sube">
            {errors.acceptTerms}
          </p>
        )}
      </div>

      <SubmitButton loading={loading} className="w-full min-h-14 text-lg">
        Empezar mi prueba gratis
      </SubmitButton>
      <p className="text-center text-tinta-2">
        ¿Ya tienes cuenta?{" "}
        <Link href="/ingresar" className="enlace">
          Ingresa aquí
        </Link>
      </p>
    </form>
  );
}
