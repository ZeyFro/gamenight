import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const logged = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { error: logged.error, warn: vi.fn(), info: vi.fn() } }));
const progress = vi.hoisted(() => ({ record: vi.fn(async () => ({ updated: 0, completed: 0 })) }));
vi.mock("@/lib/missions/progress-service", () => ({ recordMissionProgress: progress.record }));

import { isMissionsEnabled } from "./config";
import { runMissionsHook, trackMissionProgress } from "./hooks";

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
