import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_STORAGE_LIMIT_BYTES,
  evaluateHostingUsage,
  isComputeMeasureEnabled,
  isHostingAlertEnabled,
  levelForPercent,
  readNeonComputeSeconds,
} from "./hosting-usage";

describe("HOSTING_ALERT_ENABLED", () => {
  it("n'est actif que pour la valeur exacte « true »", () => {
    expect(isHostingAlertEnabled({})).toBe(false);
    for (const value of ["", "TRUE", "1", "yes", " true"]) expect(isHostingAlertEnabled({ HOSTING_ALERT_ENABLED: value })).toBe(false);
    expect(isHostingAlertEnabled({ HOSTING_ALERT_ENABLED: "true" })).toBe(true);
  });
});

describe("seuils 70 % et 90 %", () => {
  it("classe un pourcentage", () => {
    expect(levelForPercent(null)).toBe("unknown");
    expect(levelForPercent(Number.NaN)).toBe("unknown");
    expect(levelForPercent(0)).toBe("ok");
    expect(levelForPercent(69.9)).toBe("ok");
    expect(levelForPercent(70)).toBe("warn");
    expect(levelForPercent(89.9)).toBe("warn");
    expect(levelForPercent(90)).toBe("critical");
    expect(levelForPercent(250)).toBe("critical");
  });
});

describe("evaluateHostingUsage", () => {
  it("22 Mo (relevé du 22/11) : sain", () => {
    const report = evaluateHostingUsage({ storageBytes: 22 * 1024 ** 2 }, {});
    expect(report.level).toBe("ok");
    expect(report.metrics[0]).toMatchObject({ key: "storage", limit: DEFAULT_STORAGE_LIMIT_BYTES, level: "ok" });
  });
  it("70 % = alerte, 90 % = critique", () => {
    expect(evaluateHostingUsage({ storageBytes: 0.7 * DEFAULT_STORAGE_LIMIT_BYTES }, {}).level).toBe("warn");
    expect(evaluateHostingUsage({ storageBytes: 0.95 * DEFAULT_STORAGE_LIMIT_BYTES }, {}).level).toBe("critical");
  });
  it("mesure inconnue : jamais comptée comme saine ni en alerte", () => {
    const report = evaluateHostingUsage({ storageBytes: null }, {});
    expect(report.metrics[0]).toMatchObject({ used: null, percent: null, level: "unknown" });
    expect(report.level).toBe("unknown");
  });
  it("la limite se corrige par variable ; une valeur invalide revient au défaut", () => {
    expect(evaluateHostingUsage({ storageBytes: 800 }, { HOSTING_STORAGE_LIMIT_BYTES: "1000" }).metrics[0]).toMatchObject({ limit: 1000, percent: 80, level: "warn" });
    for (const bad of ["abc", "0", "-5", ""]) expect(evaluateHostingUsage({ storageBytes: 1 }, { HOSTING_STORAGE_LIMIT_BYTES: bad }).metrics[0].limit).toBe(DEFAULT_STORAGE_LIMIT_BYTES);
  });
  it("rappelle que le temps de calcul Neon se relève à la main", () => {
    expect(evaluateHostingUsage({ storageBytes: 1 }, {}).manual.join(" ")).toContain("Temps de calcul Neon");
  });
});

describe("temps de calcul Neon", () => {
  const env = { HOSTING_COMPUTE_ENABLED: "true", NEON_API_URL: "https://api.exemple.invalid/v2/", NEON_API_KEY: "CLE-FICTIVE", NEON_PROJECT_ID: "projet-fictif-123" };
  afterEach(() => vi.unstubAllGlobals());
  const repondre = (status: number, body: unknown) => {
    const appel = vi.fn(async () => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", appel);
    return appel;
  };

  it("éteint par défaut, incomplet sans chacune des variables, et jamais sur le serveur maison", () => {
    expect(isComputeMeasureEnabled(env)).toBe(true);
    for (const autre of [{}, { ...env, HOSTING_COMPUTE_ENABLED: "1" }, { ...env, NEON_API_URL: "" }, { ...env, NEON_API_KEY: "" }, { ...env, NEON_PROJECT_ID: "" }, { ...env, DATABASE_DRIVER: "native" }]) {
      expect(isComputeMeasureEnabled(autre)).toBe(false);
    }
    expect(evaluateHostingUsage({ storageBytes: 1 }, {}).metrics).toHaveLength(1);
  });
  it("lit compute_time_seconds du projet, avec la clé en en-tête seulement", async () => {
    const appel = repondre(200, { project: { compute_time_seconds: 4321 } });
    expect(await readNeonComputeSeconds(env)).toBe(4321);
    const [url, init] = appel.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.exemple.invalid/v2/projects/projet-fictif-123");
    expect(init.method ?? "GET").toBe("GET");
    expect(init.signal).toBeDefined();
  });
  it("refus ou réponse inattendue : erreur sans la clé", async () => {
    for (const [status, body] of [[401, {}], [200, {}], [200, { project: { compute_time_seconds: "12" } }]] as const) {
      repondre(status, body);
      await expect(readNeonComputeSeconds(env)).rejects.toThrow(/^API Neon/);
    }
  });
  it("adresse sans https ou projet mal formé : la clé n'est envoyée nulle part", async () => {
    const appel = repondre(200, {});
    await expect(readNeonComputeSeconds({ ...env, NEON_API_URL: "http://api.exemple.invalid" })).rejects.toThrow("https");
    await expect(readNeonComputeSeconds({ ...env, NEON_PROJECT_ID: "../x" })).rejects.toThrow("mal formé");
    expect(appel).not.toHaveBeenCalled();
  });
  // #1154 : fetch recopiait la clé dans son message d'erreur.
  it("clé mal collée : refusée sans être recopiée ni envoyée", async () => {
    const appel = repondre(200, {});
    const erreur = await readNeonComputeSeconds({ ...env, NEON_API_KEY: "CLE-FIC\nTIVE" }).catch((e: Error) => e.message);
    expect(erreur).toContain("NEON_API_KEY mal formée");
    expect(erreur).not.toContain("CLE-FIC");
    expect(appel).not.toHaveBeenCalled();
  });
  it("la limite se corrige par variable", () => {
    const report = evaluateHostingUsage({ storageBytes: 1, computeSeconds: 3600 }, { ...env, HOSTING_COMPUTE_LIMIT_CU_HOURS: "2" });
    expect(report.metrics[1]).toMatchObject({ limit: 7200, percent: 50 });
  });
});
