"use client";

import { CreditCard, FlaskConical, Lock } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { formatCop, type SubscriptionDTO, type WompiConfigDTO } from "@arrox/shared";
import { Field, Notice, SubmitButton } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

function luhn(num: string) {
  let sum = 0;
  let dbl = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let d = Number(num[i]);
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

function groups(digits: string) {
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ");
}

interface WompiTokenResponse {
  status?: string;
  data?: { id?: string };
  error?: { type?: string; reason?: string; messages?: Record<string, string[]> };
}

/**
 * Tokeniza la tarjeta DIRECTO contra Wompi desde el navegador (llave pública).
 * Los datos de la tarjeta nunca pasan por la API de Arrox: a ella solo le llega el token.
 */
async function tokenizeCard(cfg: WompiConfigDTO, card: { number: string; cvc: string; exp_month: string; exp_year: string; card_holder: string }) {
  if (cfg.mode === "mock") return "tok_mock";
  let res: Response;
  try {
    res = await fetch(`${cfg.apiBaseUrl.replace(/\/$/, "")}/tokens/cards`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.publicKey}` },
      body: JSON.stringify(card),
      credentials: "omit",
      cache: "no-store",
    });
  } catch {
    throw new Error("No pudimos conectar con Wompi. Revisa tu internet e intenta de nuevo.");
  }
  const json = (await res.json().catch(() => ({}))) as WompiTokenResponse;
  const id = json.data?.id;
  if (!res.ok || !id) {
    const msgs = json.error?.messages ? Object.values(json.error.messages).flat().join(" ") : "";
    throw new Error(`Wompi no aceptó la tarjeta. Revisa los datos.${msgs ? ` (${msgs})` : ""}`);
  }
  return id;
}

export function CardForm({ config, onDone }: { config: WompiConfigDTO; onDone: (s: SubscriptionDTO) => void }) {
  const [number, setNumber] = useState("");
  const [holder, setHolder] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [cvc, setCvc] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const acceptId = useId();
  const mock = config.mode === "mock";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const digits = number.replace(/\D/g, "");
    const errs: Record<string, string> = {};
    if (digits.length < 13 || digits.length > 19 || (!mock && !luhn(digits))) errs.number = "Número de tarjeta inválido";
    if (holder.trim().length < 5) errs.holder = "Escribe el nombre como aparece en la tarjeta";
    const mm = Number(month);
    if (!/^\d{2}$/.test(month) || mm < 1 || mm > 12) errs.month = "Mes inválido (01 a 12)";
    if (!/^\d{2}$/.test(year)) errs.year = "Año inválido (2 dígitos)";
    else {
      const now = new Date();
      const yy = now.getFullYear() % 100;
      const y = Number(year);
      if (y < yy || (y === yy && mm < now.getMonth() + 1)) errs.year = "La tarjeta está vencida";
    }
    if (!/^\d{3,4}$/.test(cvc)) errs.cvc = "3 o 4 dígitos";
    if (!accepted) errs.accept = "Debes aceptar para continuar";
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setFormError(null);
    setLoading(true);
    try {
      const token = await tokenizeCard(config, {
        number: digits,
        cvc,
        exp_month: month,
        exp_year: year,
        card_holder: holder.trim(),
      });
      const sub = await api.createPaymentSource({
        type: "CARD",
        token,
        acceptanceToken: config.acceptanceToken,
        personalDataAuthToken: config.personalDataAuthToken,
      });
      // Borramos los datos de la tarjeta de la memoria del formulario.
      setNumber("");
      setCvc("");
      setMonth("");
      setYear("");
      onDone(sub);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  const d = (k: string) => (errors[k] ? `${k}-error` : undefined);

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4" autoComplete="on">
      {mock && (
        <Notice tone="alerta" title="Modo de pruebas">
          <span className="inline-flex items-center gap-1">
            <FlaskConical aria-hidden="true" className="size-4" />
            No se contacta a Wompi ni se hace ningún cobro real. Puedes usar 4242 4242 4242 4242.
          </span>
        </Notice>
      )}
      {formError && <Notice tone="error">{formError}</Notice>}

      <Field id="number" label="Número de la tarjeta" error={errors.number}>
        <div className="relative">
          <CreditCard aria-hidden="true" className="absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-tinta-3" />
          <input
            id="number"
            name="cardnumber"
            inputMode="numeric"
            autoComplete="cc-number"
            className="campo num pl-11 tracking-wider"
            placeholder="0000 0000 0000 0000"
            value={groups(number)}
            onChange={(e) => setNumber(e.target.value.replace(/\D/g, "").slice(0, 19))}
            aria-invalid={!!errors.number}
            aria-describedby={d("number")}
          />
        </div>
      </Field>
      <Field id="holder" label="Nombre del titular" error={errors.holder}>
        <input
          id="holder"
          name="ccname"
          autoComplete="cc-name"
          className="campo uppercase"
          value={holder}
          onChange={(e) => setHolder(e.target.value.slice(0, 60))}
          aria-invalid={!!errors.holder}
          aria-describedby={d("holder")}
        />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field id="month" label="Mes" error={errors.month}>
          <input
            id="month"
            name="cc-exp-month"
            inputMode="numeric"
            autoComplete="cc-exp-month"
            placeholder="MM"
            className="campo num text-center"
            value={month}
            onChange={(e) => setMonth(e.target.value.replace(/\D/g, "").slice(0, 2))}
            aria-invalid={!!errors.month}
            aria-describedby={d("month")}
          />
        </Field>
        <Field id="year" label="Año" error={errors.year}>
          <input
            id="year"
            name="cc-exp-year"
            inputMode="numeric"
            autoComplete="cc-exp-year"
            placeholder="AA"
            className="campo num text-center"
            value={year}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, "");
              setYear(v.length === 4 ? v.slice(2) : v.slice(0, 2));
            }}
            aria-invalid={!!errors.year}
            aria-describedby={d("year")}
          />
        </Field>
        <Field id="cvc" label="CVC" error={errors.cvc}>
          <input
            id="cvc"
            name="cvc"
            inputMode="numeric"
            autoComplete="cc-csc"
            placeholder="123"
            className="campo num text-center"
            value={cvc}
            onChange={(e) => setCvc(e.target.value.replace(/\D/g, "").slice(0, 4))}
            aria-invalid={!!errors.cvc}
            aria-describedby={d("cvc")}
          />
        </Field>
      </div>

      <div>
        <label htmlFor={acceptId} className="flex cursor-pointer items-start gap-3 rounded-xl p-1">
          <input
            id={acceptId}
            type="checkbox"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            className="mt-1 size-6 shrink-0 accent-[#1d4a2c]"
            aria-invalid={!!errors.accept}
            aria-describedby={errors.accept ? "accept-error" : undefined}
          />
          <span className="text-[0.95rem]">
            Acepto el{" "}
            <a href={config.acceptancePermalink} target="_blank" rel="noopener noreferrer" className="enlace">
              reglamento de uso de Wompi
            </a>{" "}
            y autorizo el{" "}
            <a href={config.personalDataAuthPermalink} target="_blank" rel="noopener noreferrer" className="enlace">
              tratamiento de mis datos personales
            </a>
            . Autorizo el cobro automático de {formatCop(config.priceCop)} cada mes hasta que lo cancele.
          </span>
        </label>
        {errors.accept && (
          <p id="accept-error" className="mt-1 text-sm font-bold text-sube">
            {errors.accept}
          </p>
        )}
      </div>

      <SubmitButton loading={loading} className="w-full min-h-14 text-lg">
        Activar pago automático
      </SubmitButton>
      <p className="flex items-start gap-2 text-sm text-tinta-2">
        <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        Los datos de tu tarjeta van directo a Wompi de forma segura. Arrox nunca los recibe ni los guarda.
      </p>
    </form>
  );
}
