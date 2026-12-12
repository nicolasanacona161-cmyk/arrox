import Link from "next/link";
import { Logo } from "./ui";

export function SiteHeader() {
  return (
    <header className="relative z-10">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <Link href="/" aria-label="Arrox, ir al inicio" className="rounded-xl">
          <Logo />
        </Link>
        <nav aria-label="Cuenta" className="flex items-center gap-2">
          <Link href="/ingresar" className="btn btn-suave btn-sm bg-transparent">
            Ingresar
          </Link>
          <Link href="/registro" className="btn btn-primario btn-sm">
            Prueba gratis
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-linea bg-papel-2/70">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-start sm:justify-between sm:px-6">
        <div className="max-w-sm space-y-2">
          <Logo />
          <p className="text-sm text-tinta-2">
            Precio nacional del arroz y predicciones para tiendas de barrio en Colombia.
          </p>
        </div>
        <nav aria-label="Legal" className="flex flex-col gap-3 text-[0.98rem]">
          <Link href="/terminos" className="enlace py-1">
            Términos y condiciones
          </Link>
          <Link href="/privacidad" className="enlace py-1">
            Política de tratamiento de datos
          </Link>
          <Link href="/ingresar" className="enlace py-1">
            Ingresar a mi cuenta
          </Link>
        </nav>
      </div>
      <p className="pb-8 text-center text-xs text-tinta-3">© {new Date().getFullYear()} Arrox · Hecho en Colombia</p>
    </footer>
  );
}
