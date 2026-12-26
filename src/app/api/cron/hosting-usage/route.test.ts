import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reads = vi.hoisted(() => ({ size: vi.fn(), compute: vi.fn() }));
vi.mock("@/lib/hosting-usage", async () => {
  const actual = await vi.importActual<typeof import("@/lib/hosting-usage")>("@/lib/hosting-usage");
  return { ...actual, readDatabaseSizeBytes: reads.size, readNeonComputeSeconds: reads.compute };
});
const logger = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger }));

import { GET } from "./route";

const SECRET = "SECRET-CRON-FICTIF";
const call = (header: string | null = `Bearer ${SECRET}`) =>
  GET(new Request("https://example.test/api/cron/hosting-usage", { headers: header ? { authorization: header } : {} }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.stubEnv("HOSTING_ALERT_ENABLED", "true");
  reads.size.mockResolvedValue(22 * 1024 ** 2);
  reads.compute.mockResolvedValue(10 * 3600);
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/hosting-usage", () => {
  it("fail-closed : 503 sans CRON_SECRET, 401 avec un mauvais secret ou sans en-tête, aucune lecture", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call()).status).toBe(503);
    vi.stubEnv("CRON_SECRET", SECRET);
    expect((await call("Bearer autre")).status).toBe(401);
    expect((await call(null)).status).toBe(401);
    expect(reads.size).not.toHaveBeenCalled();
  });
  it("éteint : {enabled:false} en 200, aucune lecture", async () => {
    vi.stubEnv("HOSTING_ALERT_ENABLED", "false");
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ enabled: false });
    expect(reads.size).not.toHaveBeenCalled();
  });
  it("sous les seuils : 200 « ok », avec le rappel du temps de calcul à relever à la main", async () => {
    const response = await call();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ status: "ok", level: "ok", readErrors: [] });
    expect(body.manual).toHaveLength(1);
    expect(logger.error).not.toHaveBeenCalled();
  });
  it("à 70 % : 503 « alert » (le moniteur externe prévient par e-mail) ; à 90 % : critique", async () => {
    reads.size.mockResolvedValue(0.75 * 1024 ** 3);
    const warn = await call();
    expect(warn.status).toBe(503);
    expect(await warn.json()).toMatchObject({ status: "alert", level: "warn" });
    reads.size.mockResolvedValue(0.95 * 1024 ** 3);
    const critical = await call();
    expect(critical.status).toBe(503);
    expect((await critical.json()).level).toBe("critical");
    expect(logger.error).toHaveBeenCalled();
  });
  it("une lecture qui échoue n'est jamais « ok » : 503 « unknown », journalisée et signalée", async () => {
    reads.size.mockRejectedValue(new Error("base indisponible"));
    const response = await call();
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.status).toBe("unknown");
    expect(body.readErrors).toEqual(["storage"]);
    expect(body.level).toBe("unknown");
    expect(logger.error).toHaveBeenCalled();
  });
  const allumerCalcul = () => {
    vi.stubEnv("HOSTING_COMPUTE_ENABLED", "true");
    vi.stubEnv("NEON_API_URL", "https://api.exemple.invalid/v2");
    vi.stubEnv("NEON_API_KEY", "CLE-FICTIVE");
    vi.stubEnv("NEON_PROJECT_ID", "projet-fictif-123");
  };
  it("calcul éteint ou incomplet : l'API n'est jamais appelée", async () => {
    allumerCalcul();
    vi.stubEnv("HOSTING_COMPUTE_ENABLED", "");
    await call();
    allumerCalcul();
    vi.stubEnv("NEON_API_KEY", "");
    await call();
    expect(reads.compute).not.toHaveBeenCalled();
  });
  it("calcul allumé : 70 h sur 100 = 503 « alert », même si le stockage est sain", async () => {
    allumerCalcul();
    reads.compute.mockResolvedValue(70 * 3600);
    const response = await call();
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body).toMatchObject({ status: "alert", level: "warn", manual: [] });
    expect(body.metrics[1]).toMatchObject({ key: "compute", percent: 70 });
  });
  it("calcul illisible : « unknown » ; calcul à 100 % et base arrêtée : « alert » critique", async () => {
    allumerCalcul();
    reads.compute.mockRejectedValue(new Error("API Neon : HTTP 401"));
    expect(await (await call()).json()).toMatchObject({ status: "unknown", readErrors: ["compute"] });
    reads.compute.mockResolvedValue(100 * 3600);
    reads.size.mockRejectedValue(new Error("quota"));
    expect(await (await call()).json()).toMatchObject({ status: "alert", level: "critical", readErrors: ["storage"] });
  });
  it("la réponse ne contient jamais le secret ni une variable d'environnement", async () => {
    const text = await (await call()).text();
    expect(text).not.toContain(SECRET);
  });
});
