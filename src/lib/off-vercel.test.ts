import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { publicAppOrigin, publicLink } from "./app-url";
import { EXTERNAL_TIMEOUT_MS, externalSignal } from "./external-timeout";
import { evaluateHostingUsage } from "./hosting-usage";
import { NATIVE_CONNECTION_LIMIT, withConnectionLimit } from "./prisma";
import { checkRateLimit, rateLimitBucketCount } from "./rate-limit";

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  return entry.isDirectory() ? files(path) : /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
});
const read = (path: string) => readFileSync(path, "utf8");

describe("origine publique unique", () => {
  it("AUTH_URL en HTTPS d'abord, puis l'origine Vercel, jamais une adresse locale", () => {
    expect(publicLink("/sessions/1", { AUTH_URL: "https://jeux.example.org/" })).toBe("https://jeux.example.org/sessions/1");
    expect(publicAppOrigin({ AUTH_URL: "https://jeux.example.org", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "autre.example" })).toBe("https://jeux.example.org");
    expect(publicAppOrigin({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "gn.example" })).toBe("https://gn.example");
    for (const env of [{}, { AUTH_URL: "http://localhost:3000" }]) {
      expect(publicAppOrigin(env)).toBeNull();
      expect(publicLink("/sessions/1", env)).toBe("sur GameNight");
    }
  });
  it("plus aucune adresse localhost dans le code de l'application", () => {
    expect(files("src").filter((path) => read(path).includes("http://localhost"))).toEqual(["src/lib/app-url.ts"]); // commentaire seulement
  });
});

describe("appels sortants bornés", () => {
  it("garde le signal de l'appelant, sinon pose un délai", () => {
    const own = new AbortController().signal;
    expect(externalSignal(own)).toBe(own);
    vi.useFakeTimers();
    expect(externalSignal().aborted).toBe(false);
    vi.useRealTimers();
    expect(EXTERNAL_TIMEOUT_MS).toBeLessThan(45_000);
  });
  it("aucun fetch côté serveur sans signal", () => {
    const missing = files("src").filter((path) => !/^"use client"/m.test(read(path))).flatMap((path) => {
      const source = read(path);
      return [...source.matchAll(/(?<![\w.])fetch(?:Impl)?\(/g)]
        .map((match) => source.slice(match.index, match.index + 1_000))
        .filter((call) => !/^fetch(Impl)?\(["'`]\/api/.test(call) && !/signal/.test(call))
        .map((call) => `${path} : ${call.slice(0, 60)}`);
    });
    expect(missing).toEqual([]);
  });
});

describe("limite de débit : mémoire bornée", () => {
  afterEach(() => { vi.useRealTimers(); });
  it("oublie les compteurs expirés sans toucher à ceux qui comptent encore", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2031-01-01T00:00:00Z"));
    for (let i = 0; i < 500; i++) checkRateLimit(`u${i}`, "purge-court");
    checkRateLimit("long", "purge-long", { limit: 1, windowMs: 3_600_000 });
    expect(rateLimitBucketCount()).toBeGreaterThanOrEqual(501);
    vi.setSystemTime(new Date("2031-01-01T00:02:00Z"));
    expect(checkRateLimit("long", "purge-long", { limit: 1, windowMs: 3_600_000 })).toBe(false);
    expect(rateLimitBucketCount()).toBe(1);
  });
});

describe("PostgreSQL local", () => {
  it("aucune alerte sur le plafond gratuit de Neon ; un plafond déclaré est respecté", () => {
    const big = { storageBytes: 50 * 1024 ** 3 };
    expect(evaluateHostingUsage(big, { DATABASE_DRIVER: "native" })).toMatchObject({ level: "unknown", manual: [], metrics: [{ limit: null, percent: null, label: "Stockage de la base" }] });
    expect(evaluateHostingUsage(big, { DATABASE_DRIVER: "native", HOSTING_STORAGE_LIMIT_BYTES: String(60 * 1024 ** 3) }).level).toBe("warn");
    expect(evaluateHostingUsage(big, {}).level).toBe("critical");
  });
  it("fixe la taille du pool sans écraser un réglage explicite", () => {
    expect(withConnectionLimit("postgresql://h/b")).toBe(`postgresql://h/b?connection_limit=${NATIVE_CONNECTION_LIMIT}`);
    expect(withConnectionLimit("postgresql://h/b?sslmode=disable")).toBe(`postgresql://h/b?sslmode=disable&connection_limit=${NATIVE_CONNECTION_LIMIT}`);
    expect(withConnectionLimit("postgresql://h/b?connection_limit=3")).toBe("postgresql://h/b?connection_limit=3");
    expect(withConnectionLimit(undefined)).toBeUndefined();
  });
});

describe("écoute réseau", () => {
  it("127.0.0.1 par défaut, 0.0.0.0 sur demande, le reste refusé", async () => {
    const { listenHost } = await import(/* @vite-ignore */ pathToFileURL(resolve("scripts/gamenight-server.mjs")).href) as { listenHost: (env: Record<string, string | undefined>) => string };
    expect(listenHost({})).toBe("127.0.0.1");
    expect(listenHost({ GAMENIGHT_LISTEN_HOST: "" })).toBe("127.0.0.1");
    expect(listenHost({ GAMENIGHT_LISTEN_HOST: "0.0.0.0" })).toBe("0.0.0.0");
    for (const bad of ["::", "192.168.1.10", "localhost"]) expect(() => listenHost({ GAMENIGHT_LISTEN_HOST: bad })).toThrow("GAMENIGHT_LISTEN_HOST");
  });
});
