import { Scale } from "lucide-react";
import { SiteFooter, SiteHeader } from "./site-chrome";

export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <SiteHeader />
      <main id="contenido" className="mx-auto max-w-3xl px-4 pb-20 pt-6 sm:px-6">
        <div
          role="note"
          className="flex gap-3 rounded-2xl border-2 border-dashed border-alerta/50 bg-alerta-50 p-4 text-[0.98rem]"
        >
          <Scale aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-alerta" />
          <p>
            <strong>Texto base pendiente de revisión por un abogado.</strong> Los datos entre corchetes [ ] deben
            completarse antes de publicar la plataforma.
          </p>
        </div>
        <h1 className="mt-8 text-4xl sm:text-5xl">{title}</h1>
        <p className="mt-2 text-tinta-2">Última actualización: {updated}</p>
        <article className="legal mt-8 space-y-4 text-[1.0625rem] leading-relaxed [&_h2]:mt-10 [&_h2]:text-2xl [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:space-y-1.5">
          {children}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
