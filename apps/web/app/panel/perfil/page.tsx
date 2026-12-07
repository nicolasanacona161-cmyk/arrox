"use client";

import { LogOut, MessageCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { updateProfileSchema } from "@arrox/shared";
import { PageTitle } from "@/components/panel/panel-header";
import { Field, Notice, SubmitButton } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { apiFieldErrors, validate } from "@/lib/forms";
import { fmtDate } from "@/lib/format";
import { logout, useSession } from "@/lib/session";

export default function PerfilPage() {
  const { me, setMe } = useSession();
  const u = me.user;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tone: "exito" | "error"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [whatsapp, setWhatsapp] = useState(u.whatsappOptIn);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const v = validate(updateProfileSchema, {
      name: fd.get("name"),
      businessName: fd.get("businessName"),
      phone: String(fd.get("phone") ?? "").replace(/\s|-/g, ""),
      city: fd.get("city"),
      whatsappOptIn: whatsapp,
    });
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    setMsg(null);
    setLoading(true);
    try {
      const user = await api.updateProfile(v.data);
      setMe((prev) => ({ ...prev!, user }));
      setMsg({ tone: "exito", text: "Guardamos tus cambios." });
    } catch (err) {
      setErrors(apiFieldErrors(err));
      setMsg({ tone: "error", text: errorMessage(err) });
    } finally {
      setLoading(false);
    }
  }

  const d = (k: string, hint?: boolean) => (errors[k] ? `${k}-error` : hint ? `${k}-hint` : undefined);

  return (
    <>
      <PageTitle kicker="Mi cuenta" title="Perfil de la tienda" />
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <form onSubmit={onSubmit} noValidate className="tarjeta space-y-5 p-5 sm:p-6">
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <Field id="businessName" label="Nombre de la tienda" error={errors.businessName}>
            <input
              id="businessName"
              name="businessName"
              defaultValue={u.businessName}
              autoComplete="organization"
              className="campo"
              aria-invalid={!!errors.businessName}
              aria-describedby={d("businessName")}
            />
          </Field>
          <Field id="name" label="Tu nombre" error={errors.name}>
            <input
              id="name"
              name="name"
              defaultValue={u.name}
              autoComplete="name"
              className="campo"
              aria-invalid={!!errors.name}
              aria-describedby={d("name")}
            />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="phone" label="Celular" error={errors.phone} hint="10 dígitos, empieza por 3">
              <input
                id="phone"
                name="phone"
                type="tel"
                inputMode="numeric"
                defaultValue={u.phone}
                autoComplete="tel-national"
                className="campo num"
                aria-invalid={!!errors.phone}
                aria-describedby={d("phone", true)}
              />
            </Field>
            <Field id="city" label="Ciudad o municipio" error={errors.city}>
              <input
                id="city"
                name="city"
                defaultValue={u.city}
                autoComplete="address-level2"
                className="campo"
                aria-invalid={!!errors.city}
                aria-describedby={d("city")}
              />
            </Field>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border-2 border-dashed border-linea bg-papel/60 p-4">
            <input
              type="checkbox"
              checked={whatsapp}
              onChange={(e) => setWhatsapp(e.target.checked)}
              className="mt-1 size-6 shrink-0 accent-[#1d4a2c]"
            />
            <span>
              <span className="flex items-center gap-2 font-bold">
                <MessageCircle aria-hidden="true" className="size-5 text-arrozal" />
                Quiero recibir alertas por WhatsApp
                <span className="sello rounded-full bg-espiga-50 px-2 py-1 text-[0.65rem] text-espiga-900">
                  Próximamente
                </span>
              </span>
              <span className="mt-1 block text-sm text-tinta-2">
                Cuando activemos este canal te escribiremos al {u.phone} con predicciones nuevas y tus alarmas de
                precio. Puedes quitarlo cuando quieras.
              </span>
            </span>
          </label>

          <SubmitButton loading={loading} className="w-full sm:w-auto">
            Guardar cambios
          </SubmitButton>
        </form>

        <aside className="space-y-4">
          <div className="tarjeta p-5">
            <h2 className="text-xl">Datos de acceso</h2>
            <dl className="mt-3 space-y-2 text-[0.98rem]">
              <div>
                <dt className="text-sm text-tinta-2">Correo</dt>
                <dd className="break-all font-bold">{u.email}</dd>
              </div>
              <div>
                <dt className="text-sm text-tinta-2">Cliente desde</dt>
                <dd className="font-bold">{fmtDate(u.createdAt)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-sm text-tinta-2">
              ¿Quieres cambiar la contraseña? Sal de tu cuenta y usa «Olvidé mi contraseña».
            </p>
          </div>
          <button type="button" onClick={logout} className="btn btn-borde w-full">
            <LogOut aria-hidden="true" className="size-5" /> Salir de mi cuenta
          </button>
        </aside>
      </div>
    </>
  );
}
