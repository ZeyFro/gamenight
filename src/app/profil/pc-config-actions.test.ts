import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ user: vi.fn(), upsert: vi.fn(), rate: vi.fn(), revalidate: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/prisma", () => ({ prisma: { userPcConfig: { upsert: mocks.upsert } } }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: mocks.rate }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw Error(`REDIRECT:${url}`); } }));
import { updatePcConfigAction } from "./pc-config-actions";

function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  data.set("cpu", "Intel i7-13700K");
  data.set("gpu", "RTX 4070");
  data.set("ram", "32 Go DDR5");
  data.set("peripherals", "Écran 27'' 165 Hz");
  for (const [key, value] of Object.entries(overrides)) data.set(key, value);
  return data;
}
beforeEach(() => { vi.clearAllMocks(); mocks.user.mockResolvedValue({ id: "self" }); mocks.rate.mockReturnValue(true); mocks.upsert.mockResolvedValue({}); });

describe("édition de sa config PC", () => {
  it("écrit les 4 champs pour la session, jamais pour un autre identifiant forgé", async () => {
    const data = form(); data.set("userId", "victime");
    await expect(updatePcConfigAction(data)).rejects.toThrow("pcConfig=ok");
    expect(mocks.upsert).toHaveBeenCalledExactlyOnceWith({
      where: { userId: "self" },
      create: { userId: "self", cpu: "Intel i7-13700K", gpu: "RTX 4070", ram: "32 Go DDR5", peripherals: "Écran 27'' 165 Hz" },
      update: { cpu: "Intel i7-13700K", gpu: "RTX 4070", ram: "32 Go DDR5", peripherals: "Écran 27'' 165 Hz" },
    });
    expect(mocks.revalidate).toHaveBeenCalledWith("/potes/self", "layout");
  });

  it("accepte des champs vides (effacement) : transformés en null", async () => {
    await expect(updatePcConfigAction(form({ cpu: "", gpu: "", ram: "", peripherals: "" }))).rejects.toThrow("pcConfig=ok");
    expect(mocks.upsert).toHaveBeenCalledExactlyOnceWith({
      where: { userId: "self" },
      create: { userId: "self", cpu: null, gpu: null, ram: null, peripherals: null },
      update: { cpu: null, gpu: null, ram: null, peripherals: null },
    });
  });

  it("exige une session et limite la fréquence avant toute écriture", async () => {
    mocks.user.mockResolvedValue(null);
    await expect(updatePcConfigAction(form())).rejects.toThrow("REDIRECT:/");
    mocks.user.mockResolvedValue({ id: "self" }); mocks.rate.mockReturnValue(false);
    await expect(updatePcConfigAction(form())).rejects.toThrow("pcConfig=rate_limited");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("refuse un champ trop long sans écriture", async () => {
    await expect(updatePcConfigAction(form({ cpu: "a".repeat(121) }))).rejects.toThrow("pcConfig=invalide");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("laisse remonter une panne d'écriture", async () => {
    mocks.upsert.mockRejectedValue(new Error("database unavailable"));
    await expect(updatePcConfigAction(form())).rejects.toThrow("database unavailable");
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
});
