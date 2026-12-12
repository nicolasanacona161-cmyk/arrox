import { BellRing, Calculator, ChartLine, ChevronDown, Lock, ShieldCheck, Store } from "lucide-react";
import Link from "next/link";
import { DISCLAIMER, PLAN, formatCop } from "@arrox/shared";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { TeaserCard } from "@/components/teaser-card";

const PASOS = [
  {
    n: "1",
    titulo: "Mira el precio de hoy",
    texto:
      "Bulto de 50 kg corriente, excelso y premium, marcas como Diana, Roa o Florhuila, y el paddy verde. Con su precio por arroba y por libra.",
    Icon: ChartLine,
  },
  {
    n: "2",
    titulo: "Lee la predicción",
    texto: "Te decimos si va a subir o bajar, cuánto y hacia qué fecha. Una persona la revisa antes de publicarla.",
    Icon: BellRing,
  },
  {
    n: "3",
    titulo: "Compra a tiempo",
    texto: "Llena la bodega antes de la subida y calcula a cuánto vender la libra para no perder margen.",
    Icon: Calculator,
  },
];

const PREGUNTAS = [
  {
    q: "¿Las predicciones son seguras?",
    a: `No. ${DISCLAIMER} Cada predicción la revisa una persona de nuestro equipo antes de publicarla y te mostramos qué tan confiable es, para que decidas con más información.`,
  },
  {
    q: "¿De dónde salen los precios?",
    a: "Nuestro equipo recopila y revisa los precios nacionales del arroz y los carga en Arrox. Cada precio muestra la fecha en que se actualizó, para que sepas qué tan reciente es.",
  },
  {
    q: "¿Cuánto cuesta y cómo pago?",
    a: `${formatCop(PLAN.priceCop)} al mes. Los primeros ${PLAN.trialDays} días son gratis y no tienes que poner tarjeta para empezar. Después puedes pagar con tarjeta (cobro automático), PSE o Nequi a través de Wompi.`,
  },
  {
    q: "¿Puedo cancelar cuando quiera?",
    a: "Sí. Lo cancelas desde tu cuenta en un clic y sigues viendo todo hasta el último día que ya pagaste. No hay cláusulas de permanencia.",
  },
  {
    q: "¿Cómo me entero cuando hay una predicción nueva?",
    a: "Te avisamos dentro de la página, en la campanita de tu panel. Pronto también podrás recibir alertas por WhatsApp si lo autorizas.",
  },
  {
    q: "¿Me sirve si vendo por libra?",
    a: "Claro. Todos los precios vienen convertidos de bulto a arroba y a libra, y la calculadora te dice a cuánto vender la libra para ganar el porcentaje que quieras.",
  },
];

export default function LandingPage() {
  return (
    <>
      <SiteHeader />
      <main id="contenido">
        <section className="relative overflow-hidden">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-6 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:pb-24 lg:pt-12">
            <div>
              <p className="sello animate-subir inline-flex items-center gap-2 rounded-full border border-espiga/50 bg-espiga-50 px-3 py-2 text-espiga-900">
                <Store aria-hidden="true" className="size-4" /> Para tenderos de Colombia
              </p>
              <h1
                className="animate-subir mt-5 text-[2.6rem] leading-[1.04] text-tinta sm:text-6xl lg:text-[4.4rem]"
                style={{ animationDelay: "80ms" }}
              >
                Sepa cuándo va a subir el arroz{" "}
                <span className="text-arrozal underline decoration-espiga decoration-[0.12em] underline-offset-[0.18em] [text-decoration-skip-ink:none]">
                  antes que los demás
                </span>
              </h1>
              <p
                className="animate-subir mt-6 max-w-xl text-lg text-tinta-2 sm:text-xl"
                style={{ animationDelay: "160ms" }}
              >
                Mira el precio nacional del bulto, la arroba y la libra, y te decimos cuándo y cuánto va a subir. Así
                compras antes y cuidas tu ganancia.
              </p>
              <div className="animate-subir mt-8 flex flex-col gap-3 sm:flex-row" style={{ animationDelay: "240ms" }}>
                <Link href="/registro" className="btn btn-primario min-h-14 px-7 text-lg">
                  Prueba {PLAN.trialDays} días gratis
                </Link>
                <Link href="/ingresar" className="btn btn-borde min-h-14 px-7 text-lg">
                  Ya tengo cuenta
                </Link>
              </div>
              <p
                className="animate-subir mt-4 flex items-center gap-2 text-tinta-2"
                style={{ animationDelay: "300ms" }}
              >
                <ShieldCheck aria-hidden="true" className="size-5 text-arrozal" />
                Sin tarjeta para empezar. Luego {formatCop(PLAN.priceCop)} al mes.
              </p>
            </div>

            <div className="animate-subir" style={{ animationDelay: "200ms" }}>
              <TeaserCard />
            </div>
          </div>

          <svg
            aria-hidden="true"
            viewBox="0 0 1440 120"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-x-0 bottom-0 -z-0 h-24 w-full"
          >
            <path d="M0 70 C 240 40, 480 100, 720 70 S 1200 40, 1440 66 L1440 120 L0 120 Z" fill="#e2ecdc" />
            <path
              d="M0 92 C 260 70, 520 118, 780 92 S 1220 70, 1440 90 L1440 120 L0 120 Z"
              fill="#2b6640"
              opacity=".25"
            />
            <path d="M0 108 C 300 96, 600 120, 900 106 S 1300 98, 1440 108 L1440 120 L0 120 Z" fill="#1d4a2c" />
          </svg>
        </section>

        <section aria-labelledby="como" className="bg-arrozal text-crudo">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
            <p className="sello text-espiga-2">Cómo funciona</p>
            <h2 id="como" className="mt-3 max-w-2xl text-4xl sm:text-5xl">
              Tres pasos, cinco minutos a la semana
            </h2>
            <ol className="mt-10 grid gap-5 md:grid-cols-3">
              {PASOS.map((p) => (
                <li key={p.n} className="relative rounded-3xl border border-crudo/15 bg-arrozal-900/40 p-6">
                  <span className="font-display text-7xl leading-none text-espiga-2/90" aria-hidden="true">
                    {p.n}
                  </span>
                  <p.Icon aria-hidden="true" className="absolute right-6 top-6 size-7 text-espiga-2" />
                  <h3 className="mt-4 text-2xl">
                    <span className="sr-only">Paso {p.n}: </span>
                    {p.titulo}
                  </h3>
                  <p className="mt-2 text-crudo/85">{p.texto}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section aria-labelledby="precio" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <div className="grid items-center gap-10 lg:grid-cols-2">
            <div>
              <p className="sello text-espiga-900">Un solo plan</p>
              <h2 id="precio" className="mt-3 text-4xl sm:text-5xl">
                Menos de lo que pierdes en un bulto mal comprado
              </h2>
              <p className="mt-4 max-w-lg text-lg text-tinta-2">
                Si el bulto sube aunque sea un poco y tú ya compraste, Arrox se pagó solo. Sin permanencia: cancelas
                cuando quieras.
              </p>
            </div>
            <div className="tarjeta costura relative mx-auto w-full max-w-md p-8 text-center">
              <p className="sello text-arrozal">{PLAN.name}</p>
              <p className="num mt-4 font-display text-6xl text-tinta">{formatCop(PLAN.priceCop)}</p>
              <p className="text-tinta-2">al mes</p>
              <p className="mx-auto mt-5 inline-block rounded-full bg-espiga-2 px-4 py-2 font-bold text-tinta">
                {PLAN.trialDays} días gratis para probar
              </p>
              <ul className="mt-6 space-y-2 text-left">
                {[
                  "Precio nacional actualizado del arroz",
                  "Predicción de cuándo y cuánto sube",
                  "Bulto, arroba y libra en un vistazo",
                  "Calculadora de margen para tu tienda",
                  "Avisos dentro de la página",
                ].map((x) => (
                  <li key={x} className="flex gap-2">
                    <span aria-hidden="true" className="mt-2 size-2 shrink-0 rotate-45 rounded-[2px] bg-espiga" />
                    {x}
                  </li>
                ))}
              </ul>
              <Link href="/registro" className="btn btn-primario mt-7 w-full min-h-14 text-lg">
                Empezar gratis
              </Link>
              <p className="mt-3 flex items-center justify-center gap-1.5 text-sm text-tinta-2">
                <Lock aria-hidden="true" className="size-4" /> Pagos seguros con Wompi: tarjeta, PSE o Nequi
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="faq" className="border-t border-linea bg-papel-2/60">
          <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:py-20">
            <h2 id="faq" className="text-4xl sm:text-5xl">
              Preguntas frecuentes
            </h2>
            <div className="mt-8 space-y-3">
              {PREGUNTAS.map((p) => (
                <details key={p.q} className="tarjeta group overflow-hidden">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-lg font-bold [&::-webkit-details-marker]:hidden">
                    {p.q}
                    <ChevronDown
                      aria-hidden="true"
                      className="size-5 shrink-0 transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <p className="px-5 pb-5 text-tinta-2">{p.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6">
          <h2 className="mx-auto max-w-2xl text-4xl sm:text-5xl">La próxima subida no te va a coger desprevenido</h2>
          <Link href="/registro" className="btn btn-espiga mt-8 min-h-14 px-8 text-lg">
            Crear mi cuenta gratis
          </Link>
          <p className="mx-auto mt-6 max-w-xl text-sm text-tinta-2">{DISCLAIMER}</p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
