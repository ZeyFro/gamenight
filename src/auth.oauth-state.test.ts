import { Auth, type AuthConfig } from "@auth/core";
import { afterEach, describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ config: null as AuthConfig | null }));
vi.mock("next-auth", () => ({
  default: (config: AuthConfig) => {
    captured.config = config;
    return { handlers: {}, signIn: vi.fn(), signOut: vi.fn(), auth: vi.fn() };
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function oauthHarness() {
  vi.stubEnv("DISCORD_CLIENT_ID", "test-client");
  vi.stubEnv("DISCORD_CLIENT_SECRET", "test-client-secret");
  await import("./auth");
  const signIn = vi.fn().mockResolvedValue(true);
  const error = vi.fn();
  const config: AuthConfig = {
    ...captured.config!,
    secret: "test-only-secret-at-least-thirty-two-characters",
    basePath: "/api/auth",
    callbacks: { signIn },
    logger: { error, warn: vi.fn(), debug: vi.fn() },
  };
  const cookies = new Map<string, string>();
  const request = async (path: string, init: RequestInit = {}) => {
    const response = await Auth(new Request(`https://app.example/api/auth/${path}`, {
      ...init,
      headers: { ...init.headers, cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join("; ") },
    }), config);
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(";");
      const index = pair.indexOf("=");
      cookies.set(pair.slice(0, index), pair.slice(index + 1));
    }
    return response;
  };
  const http = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url === "https://discord.com/api/oauth2/token") {
      return Response.json({ access_token: "simulated-token", token_type: "Bearer", expires_in: 3600 });
    }
    if (url === "https://discord.com/api/users/@me") {
      return Response.json({ id: "123456789", username: "test", email: "test@example.com", avatar: null, discriminator: "0" });
    }
    throw new Error(`Unexpected HTTP request: ${url}`);
  });
  vi.stubGlobal("fetch", http);
  async function begin() {
    const csrf = await request("csrf");
    const { csrfToken } = await csrf.json();
    const authorization = await request("signin/discord", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ csrfToken, callbackUrl: "https://app.example/" }),
    });
    return new URL(authorization.headers.get("location")!);
  }
  return { request, begin, cookies, http, signIn, error };
}

describe("S04 — sécurité du retour OAuth Discord", () => {
  it.each([
    ["absent", undefined],
    ["falsifié", "state-falsifie"],
  ])("refuse un state OAuth %s avant tout échange de code", async (_kind, returnedState) => {
    const { request, begin, http, signIn } = await oauthHarness();
    const authorization = await begin();
    const expectedState = authorization.searchParams.get("state");
    expect(expectedState).toBeTruthy();

    const params = new URLSearchParams({ code: "simulated-code" });
    if (returnedState !== undefined) params.set("state", returnedState);
    const callback = await request("callback/discord?" + params);

    expect(callback.headers.get("location")).not.toBe("https://app.example/");
    expect(signIn).not.toHaveBeenCalled();
    expect(http).not.toHaveBeenCalled();
  });

  it("un refus de consentement ne déclenche ni connexion ni import Discord", async () => {
    const { request, begin, http, signIn } = await oauthHarness();
    const authorization = await begin();
    const state = authorization.searchParams.get("state")!;

    const callback = await request("callback/discord?" + new URLSearchParams({ error: "access_denied", state }));

    expect(callback.headers.get("location")).not.toBe("https://app.example/");
    expect(signIn).not.toHaveBeenCalled();
    expect(http).not.toHaveBeenCalled();
  });
});
