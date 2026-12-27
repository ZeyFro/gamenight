import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, type NextResponse } from "next/server";

const { getValidSession, getSteamAuthUrl } = vi.hoisted(() => ({
  getValidSession: vi.fn(),
  getSteamAuthUrl: vi.fn(),
}));

vi.mock("@/lib/valid-session", () => ({ getValidSession }));
vi.mock("@/lib/steam", () => ({ getSteamAuthUrl }));

import { GET } from "./route";

/**
 * `getValidSession` (auth() + reconnexion forcée globale, voir
 * `src/lib/valid-session.ts`) doit gater cette route au même titre que
 * les pages protégées par `getCurrentUser` — un pote déconnecté de force
 * ne doit pas pouvoir démarrer un lien Steam.
 */
describe("GET /api/steam/link", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("session invalide (reconnexion forcée ou non connecté) → redirection /", async () => {
    getValidSession.mockResolvedValue(null);

    const response = await GET(new NextRequest("http://localhost/api/steam/link"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/");
    expect(getSteamAuthUrl).not.toHaveBeenCalled();
  });

  it("en https (prod) : cookie state marqué Secure", async () => {
    getValidSession.mockResolvedValue({ user: { discordId: "user-1" } });
    getSteamAuthUrl.mockReturnValue("https://steamcommunity.com/openid/login?fake=1");

    const response = await GET(new NextRequest("https://gamenight.example/api/steam/link"));

    expect(response.headers.get("set-cookie") ?? "").toMatch(/;\s*Secure/i);
  });

  // #1137 : sur le serveur maison, request.url vaut localhost:3000 derrière le tunnel.
  it("serveur maison : Steam et les redirections reviennent vers l'adresse publique (AUTH_URL)", async () => {
    vi.stubEnv("AUTH_URL", "https://gamenight.recette.test");
    getSteamAuthUrl.mockReturnValue("https://steamcommunity.com/openid/login?fake=1");
    getValidSession.mockResolvedValue({ user: { discordId: "user-1" } });
    const response = await GET(new NextRequest("https://localhost:3000/api/steam/link"));
    expect(getSteamAuthUrl.mock.calls[0][0]).toMatch(/^https:\/\/gamenight\.recette\.test\/api\/steam\/callback\?state=/);
    expect(response.headers.get("set-cookie") ?? "").toMatch(/;\s*Secure/i);
    getValidSession.mockResolvedValue(null);
    expect((await GET(new NextRequest("https://localhost:3000/api/steam/link"))).headers.get("location")).toBe("https://gamenight.recette.test/");
    vi.unstubAllEnvs();
  });

  it("session valide → redirection vers l'URL d'auth Steam", async () => {
    getValidSession.mockResolvedValue({ user: { discordId: "user-1" } });
    getSteamAuthUrl.mockReturnValue("https://steamcommunity.com/openid/login?fake=1");

    const response = await GET(new NextRequest("http://localhost/api/steam/link"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "https://steamcommunity.com/openid/login?fake=1"
    );
    const state = (response as NextResponse).cookies.get("steam_link_state")?.value;
    expect(state).toMatch(/^[0-9a-f]{32}$/);
    expect(getSteamAuthUrl).toHaveBeenCalledWith(
      `http://localhost/api/steam/callback?state=${state}`
    );
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Max-Age=600/i);
  });
});
