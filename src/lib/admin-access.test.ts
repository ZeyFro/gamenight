import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * S01 (docs/SECURITE.md) : « non-admin = 404/403 ». Le refus doit être décidé
 * AVANT l'envoi de la réponse, sinon `src/app/loading.tsx` a déjà streamé un
 * HTTP 200 et le `redirect()` de la page ne change plus le statut.
 */
const mocks = vi.hoisted(() => ({ auth: vi.fn(), userFindUnique: vi.fn(), userUpdate: vi.fn(), userUpsert: vi.fn(), userCreate: vi.fn() }));

vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    sensitiveOperationLog: { findMany: async () => [] },
    user: {
      findUnique: mocks.userFindUnique,
      update: mocks.userUpdate,
      upsert: mocks.userUpsert,
      create: mocks.userCreate,
    },
  },
}));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/force-relogin", () => ({
  shouldForceRelogin: (forceReloginAt: Date | null, sessionCreatedAt: number | undefined) =>
    forceReloginAt ? !sessionCreatedAt || sessionCreatedAt < forceReloginAt.getTime() : false,
}));
vi.mock("next/server", () => {
  class NextResponse {
    body: unknown;
    init: { status?: number; headers?: Record<string, string> } | undefined;
    constructor(body: unknown, init?: { status?: number; headers?: Record<string, string> }) {
      this.body = body;
      this.init = init;
    }
    static redirect(url: { pathname: string; search: string }, status: number) {
      return new NextResponse(null, { status, headers: { location: url.pathname + url.search } });
    }
    static next() {
      return new NextResponse(null, { status: 200, headers: {} });
    }
    get status() {
      return this.init?.status ?? 200;
    }
    get headers() {
      return new Headers(this.init?.headers ?? {});
    }
  }
  return { NextResponse, NextRequest: class {} };
});

import { hasAdminAccess } from "@/lib/admin";
import { config, proxy } from "@/proxy";
import type { NextRequest } from "next/server";

function requestFor(pathname: string, search = ""): NextRequest {
  const nextUrl = { pathname, search, clone: () => ({ pathname, search }) };
  return { nextUrl } as unknown as NextRequest;
}

describe("S01 — refus admin avant l'envoi de la réponse", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("ADMIN_DISCORD_IDS", "admin-env");
    mocks.auth.mockResolvedValue({ user: { discordId: "membre", sessionCreatedAt: Date.now() } });
    mocks.userFindUnique.mockResolvedValue({ discordId: "membre", role: "USER", forceReloginAt: null });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("un non-admin reçoit un 404, sans contenu d'administration", async () => {
    await expect(hasAdminAccess()).resolves.toBe(false);
    const response = await proxy(requestFor("/admin"));
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(String(response.body)).toContain("Page introuvable");
    expect(String(response.body)).not.toMatch(/admin|administration|journal|erreurs/i);
  });

  it("une session absente est refusée sans lire la base", async () => {
    mocks.auth.mockResolvedValue(null);
    await expect(hasAdminAccess()).resolves.toBe(false);
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
    expect((await proxy(requestFor("/admin"))).status).toBe(404);
  });

  it("un admin de ADMIN_DISCORD_IDS passe (parcours autorisé préservé)", async () => {
    mocks.userFindUnique.mockResolvedValue({ discordId: "admin-env", role: "USER", forceReloginAt: null });
    await expect(hasAdminAccess()).resolves.toBe(true);
    expect((await proxy(requestFor("/admin"))).status).toBe(200);
  });

  it("un admin par le rôle en base passe", async () => {
    mocks.userFindUnique.mockResolvedValue({ discordId: "membre", role: "ADMIN", forceReloginAt: null });
    await expect(hasAdminAccess()).resolves.toBe(true);
    expect((await proxy(requestFor("/admin"))).status).toBe(200);
  });

  it("une reconnexion forcée annule l'accès admin", async () => {
    mocks.userFindUnique.mockResolvedValue({ discordId: "admin-env", role: "ADMIN", forceReloginAt: new Date(Date.now() + 60_000) });
    await expect(hasAdminAccess()).resolves.toBe(false);
  });

  it("une visite refusée n'enregistre aucune activité (lecture seule)", async () => {
    await hasAdminAccess();
    await proxy(requestFor("/admin"));
    expect(mocks.userFindUnique).toHaveBeenCalled();
    expect(mocks.userUpdate).not.toHaveBeenCalled();
    expect(mocks.userUpsert).not.toHaveBeenCalled();
    expect(mocks.userCreate).not.toHaveBeenCalled();
  });

  it("le proxy ne couvre que /admin et la racine / (C099, Activity Discord)", () => {
    expect(config.matcher).toEqual(["/", "/admin", "/admin/:path*"]);
  });

  it("C099 : / avec frame_id et instance_id redirige en 307 vers /discord/activity, requête conservée", async () => {
    const response = await proxy(requestFor("/", "?frame_id=f&instance_id=i&platform=desktop"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("/discord/activity?frame_id=f&instance_id=i&platform=desktop");
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
  });

  it("C099 : / sans les deux paramètres reste inchangé (aucun refus admin, aucune redirection)", async () => {
    for (const search of ["", "?frame_id=f", "?instance_id=i", "?frame_id=&instance_id="]) {
      const response = await proxy(requestFor("/", search));
      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    }
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
  });

  it("les pages gardent leur propre garde serveur", () => {
    const page = readFileSync("src/app/admin/page.tsx", "utf8");
    expect(page).toContain("await requireAdmin()");
    expect(page).toContain("if (!user) notFound()");
    for (const subPage of ["src/app/admin/journal/page.tsx", "src/app/admin/erreurs/page.tsx"]) {
      const source = readFileSync(subPage, "utf8");
      expect(source).toContain("await requireAdmin()");
      expect(source).toContain('if (!admin) redirect("/")');
    }
  });
});
