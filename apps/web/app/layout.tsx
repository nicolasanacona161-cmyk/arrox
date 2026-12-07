import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Big_Shoulders_Stencil, Young_Serif } from "next/font/google";
import "./globals.css";

const display = Young_Serif({
  weight: "400",
  subsets: ["latin", "latin-ext"],
  variable: "--font-young-serif",
  display: "swap",
});

const sans = Atkinson_Hyperlegible_Next({
  subsets: ["latin", "latin-ext"],
  variable: "--font-atkinson",
  adjustFontFallback: false,
  fallback: ["Segoe UI", "system-ui", "sans-serif"],
  display: "swap",
});

const stamp = Big_Shoulders_Stencil({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-stencil",
  adjustFontFallback: false,
  fallback: ["Impact", "sans-serif"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Arrox · Sepa cuándo va a subir el arroz",
    template: "%s · Arrox",
  },
  description:
    "Precio nacional del arroz al día y la predicción de cuándo y cuánto va a subir. Para tenderos de Colombia. $12.000 al mes, 7 días gratis.",
  applicationName: "Arrox",
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#1d4a2c",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CO" className={`${display.variable} ${sans.variable} ${stamp.variable}`}>
      <body className="min-h-dvh">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-arrozal focus:px-4 focus:py-2 focus:text-crudo"
        >
          Saltar al contenido
        </a>
        {children}
      </body>
    </html>
  );
}
