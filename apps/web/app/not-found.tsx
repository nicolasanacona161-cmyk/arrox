import Link from "next/link";
import { Logo } from "@/components/ui";

export default function NotFound() {
  return (
    <main
      id="contenido"
      className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-6 px-6 text-center"
    >
      <Logo />
      <p className="sello text-espiga-900">Error 404</p>
      <h1 className="text-4xl">Este bulto no está en la bodega</h1>
      <p className="text-tinta-2">La página que buscas no existe o cambió de lugar.</p>
      <Link href="/" className="btn btn-primario">
        Volver al inicio
      </Link>
    </main>
  );
}
