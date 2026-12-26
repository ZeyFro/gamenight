import type { NextRequest } from "next/server";
import { handlers } from "@/auth";
import { pauseRedirect } from "@/lib/read-only";

/** Pendant la pause (H03), seules la lecture de la session et la déconnexion (un cookie, aucune écriture en base) restent ouvertes. */
const opensLogin = (request: NextRequest) => /\/api\/auth\/(signin|callback)(\/|$)/.test(request.nextUrl.pathname);

export async function GET(request: NextRequest) {
  const paused = opensLogin(request) ? pauseRedirect() : null;
  return paused ?? handlers.GET(request);
}

export async function POST(request: NextRequest) {
  const paused = request.nextUrl.pathname.startsWith("/api/auth/signout") ? null : pauseRedirect();
  return paused ?? handlers.POST(request);
}
