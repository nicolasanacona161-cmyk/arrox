import Link from "next/link";
import { DISCLAIMER } from "@arrox/shared";
import { Logo } from "@/components/ui";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden overflow-hidden bg-arrozal p-12 text-crudo lg:flex lg:flex-col lg:justify-between">
        <Link href="/" aria-label="Arrox, ir al inicio" className="w-fit rounded-xl">
          <Logo inverted />
        </Link>
        <div className="relative z-10 max-w-md">
          <p className="sello text-espiga-2">Precio del arroz · Colombia</p>
          <p className="mt-4 font-display text-5xl leading-[1.08]">Compra el bulto antes de que suba.</p>
          <p className="mt-5 text-lg text-crudo/80">
            Precio nacional al día, en bulto, arroba y libra, y la predicción revisada por una persona antes de
            publicarse.
          </p>
        </div>
        <p className="relative z-10 max-w-md text-sm text-crudo/70">{DISCLAIMER}</p>
        <svg
          aria-hidden="true"
          viewBox="0 0 400 400"
          className="absolute -bottom-16 -right-16 size-[28rem] text-arrozal-2"
        >
          {Array.from({ length: 9 }).map((_, i) => (
            <path
              key={i}
              d={`M${40 + i * 40} 400 C ${30 + i * 40} 300, ${60 + i * 40} 220, ${20 + i * 42} ${120 - (i % 3) * 30}`}
              stroke="currentColor"
              strokeWidth="3"
              fill="none"
            />
          ))}
          {Array.from({ length: 9 }).map((_, i) => (
            <ellipse
              key={`g${i}`}
              cx={20 + i * 42}
              cy={112 - (i % 3) * 30}
              rx="7"
              ry="14"
              fill="#c8972c"
              opacity=".8"
              transform={`rotate(-12 ${20 + i * 42} ${112 - (i % 3) * 30})`}
            />
          ))}
        </svg>
      </aside>

      <div className="flex flex-col">
        <header className="flex items-center justify-between px-4 py-4 sm:px-8 lg:hidden">
          <Link href="/" aria-label="Arrox, ir al inicio" className="rounded-xl">
            <Logo />
          </Link>
        </header>
        <main
          id="contenido"
          className="flex flex-1 items-start justify-center px-4 pb-12 pt-4 sm:px-8 lg:items-center lg:pt-12"
        >
          <div className="w-full max-w-md animate-subir">{children}</div>
        </main>
      </div>
    </div>
  );
}
