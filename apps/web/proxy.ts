import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Filtro optimista por cookie; la verificación real (rol, suscripción) la hace la API.
export function proxy(request: NextRequest) {
  if (!request.cookies.has("arrox_session")) {
    const url = request.nextUrl.clone();
    const next = request.nextUrl.pathname + request.nextUrl.search;
    url.pathname = "/ingresar";
    url.search = `?next=${encodeURIComponent(next)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/panel/:path*", "/admin/:path*"],
};
