import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const logged = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { error: logged.error, warn: vi.fn(), info: vi.fn() } }));
const progress = vi.hoisted(() => ({ record: vi.fn(async () => ({ updated: 0, completed: 0 })) }));
vi.mock("@/lib/missions/progress-service", () => ({ recordMissionProgress: progress.record }));

const service = vi.hoisted(() => ({ ensure: vi.fn() }));
vi.mock("@/lib/missions/mission-service", () => ({ ensureMissionsForUser: service.ensure }));

import { isMissionsEnabled } from "./config";
import { ensureMissionsDrawn, runMissionsHook, trackMissionProgress } from "./hooks";

describe("interrupteur MISSIONS_ENABLED", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("éteint par défaut, allumé seulement par la valeur exacte « true »", () => {
    vi.stubEnv("MISSIONS_ENABLED", "");
    expect(isMissionsEnabled()).toBe(false);
    for (const value of ["1", "TRUE", "yes", "false", " true"]) {
      vi.stubEnv("MISSIONS_ENABLED", value);
      expect(isMissionsEnabled()).toBe(false);
    }
    vi.stubEnv("MISSIONS_ENABLED", "true");
    expect(isMissionsEnabled()).toBe(true);
  });
});

describe("runMissionsHook / trackMissionProgress", () => {
  beforeEach(() => { logged.error.mockClear(); progress.record.mockClear(); progress.record.mockImplementation(async () => ({ updated: 0, completed: 0 })); });
  afterEach(() => vi.unstubAllEnvs());

  it("une panne est journalisée (jamais avalée) et renvoie le repli", async () => {
    const boom = new Error("panne missions");
    expect(await runMissionsHook("test", 7, async () => { throw boom; })).toBe(7);
    expect(logged.error).toHaveBeenCalledWith("missions-progress", boom, { hook: "test" });
  });

  it("éteint : aucun appel, le module de progression n'est même pas sollicité", async () => {
    vi.stubEnv("MISSIONS_ENABLED", "");
    await trackMissionProgress("x", "u", "c", "SESSION_VALIDATED", 1);
    expect(progress.record).not.toHaveBeenCalled();
  });

  it("allumé : transmet les arguments tels quels", async () => {
    vi.stubEnv("MISSIONS_ENABLED", "true");
    const now = new Date("2026-12-21T09:00:00Z");
    await trackMissionProgress("x", "u", "c", "BOOSTER_OPENED", 2, now);
    expect(progress.record).toHaveBeenCalledWith("u", "c", "BOOSTER_OPENED", 2, now);
  });

  it("allumé et module en panne : ne lève jamais, journalise", async () => {
    vi.stubEnv("MISSIONS_ENABLED", "true");
    progress.record.mockRejectedValueOnce(new Error("db"));
    await expect(trackMissionProgress("x", "u", "c", "BOOSTER_OPENED", 1)).resolves.toBeUndefined();
    expect(logged.error).toHaveBeenCalledTimes(1);
  });
});

describe("ensureMissionsDrawn", () => {
  beforeEach(() => { logged.error.mockClear(); service.ensure.mockReset().mockResolvedValue({ ok: true, created: 0 }); });
  afterEach(() => vi.unstubAllEnvs());

  it("éteint : aucun tirage", async () => {
    vi.stubEnv("MISSIONS_ENABLED", "");
    await ensureMissionsDrawn("x", "u", "c", new Date());
    expect(service.ensure).not.toHaveBeenCalled();
  });

  it("allumé : tire à l'instant fourni, avec l'état du TCG", async () => {
    vi.stubEnv("MISSIONS_ENABLED", "true");
    vi.stubEnv("TCG_ENABLED", "true");
    const now = new Date();
    await ensureMissionsDrawn("x", "u", "c", now);
    expect(service.ensure).toHaveBeenCalledWith("u", "c", now, { tcgUsable: true });
  });

  it("panne du tirage : journalisée, ne lève jamais", async () => {
    vi.stubEnv("MISSIONS_ENABLED", "true");
    service.ensure.mockRejectedValueOnce(new Error("db"));
    await expect(ensureMissionsDrawn("x", "u", "c", new Date())).resolves.toBeUndefined();
    expect(logged.error).toHaveBeenCalledWith("missions-progress", expect.any(Error), { hook: "x" });
  });
});
