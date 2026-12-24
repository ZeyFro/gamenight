// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { weeklyChestView, type ChestState, type WeeklyTier } from "@/lib/missions/chest-rules";
import type { MissionView } from "@/lib/missions/mission-service";
import type { MissionsScreen } from "./reads";

const mocks = vi.hoisted(() => ({ user: vi.fn(), read: vi.fn(), daily: vi.fn(), weekly: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("./reads", () => ({ getMissionsScreen: mocks.read }));
vi.mock("./actions", () => ({ openDailyChestAction: mocks.daily, openWeeklyChestAction: mocks.weekly }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (path: string) => { throw new Error(`REDIRECT ${path}`); },
  useRouter: () => ({ refresh: vi.fn() }),
}));
import MissionsPage from "./page";

let serial = 0;
const mission = (progress: number, target: number, missionType = "SESSION_VALIDATED", label = "Faire 2 soirées validées"): MissionView => ({
  id: `m${++serial}`, slot: 0, missionType, label, target, progress, percent: Math.floor((progress / target) * 100),
  status: progress >= target ? "COMPLETED" : "ACTIVE", completedAt: null,
});
const chests = (daily: ChestState, weekly: MissionView[], claimedTiers: WeeklyTier[] = []): MissionsScreen["chests"] => ({
  state: "ok", daily: { state: daily, missionsDone: daily !== "LOCKED" }, weekly: weeklyChestView({ missions: weekly, claimedTiers, tcgUsable: true }), cardsAvailable: true,
});
const show = async (data: { daily: MissionView[]; weekly: MissionView[]; chests: MissionsScreen["chests"] }) => {
  mocks.read.mockResolvedValue({
    state: "ok", chests: data.chests,
    daily: { missions: data.daily, resetsAt: new Date(Date.now() + 3 * 3_600_000 + 30_000) },
    weekly: { missions: data.weekly, resetsAt: new Date(Date.now() + 2 * 86_400_000 + 30_000) },
  });
  render(await MissionsPage());
};

beforeEach(() => { vi.stubEnv("MISSIONS_ENABLED", "true"); mocks.user.mockResolvedValue({ id: "u1" }); });
afterEach(() => {
  expect(mocks.daily).not.toHaveBeenCalled(); // un rendu n'ouvre jamais un coffre
  expect(mocks.weekly).not.toHaveBeenCalled();
  cleanup(); vi.unstubAllEnvs(); vi.clearAllMocks();
});

describe("/missions", () => {
  it("interrupteur éteint : page introuvable, sans lire la session", async () => {
    vi.stubEnv("MISSIONS_ENABLED", "");
    await expect(MissionsPage()).rejects.toThrow("NOT_FOUND");
    expect(mocks.user).not.toHaveBeenCalled();
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("sans session, ou adhésion terminée entre-temps : retour à l'accueil", async () => {
    mocks.user.mockResolvedValue(null);
    await expect(MissionsPage()).rejects.toThrow("REDIRECT /");
    mocks.user.mockResolvedValue({ id: "u1" });
    mocks.read.mockResolvedValue({ state: "not_member" });
    await expect(MissionsPage()).rejects.toThrow("REDIRECT /");
  });

  it("progression chiffrée et accessible, état terminé écrit, liens et comptes à rebours", async () => {
    const weekly = [mission(1, 2), mission(1, 1, "WISHLIST_PROPOSED", "Proposer 1 jeu à la wishlist"), mission(0, 1)];
    await show({ daily: [mission(45, 120, "STEAM_PLAY_MINUTES", "Jouer 120 minutes sur Steam")], weekly, chests: chests("LOCKED", weekly) });
    const bar = screen.getByRole("progressbar", { name: "Jouer 120 minutes sur Steam" });
    expect([bar.getAttribute("aria-valuenow"), bar.getAttribute("aria-valuemax"), bar.getAttribute("aria-valuetext")]).toEqual(["45", "120", "45 sur 120"]);
    expect(screen.getByText("45 / 120")).toBeTruthy();
    expect(screen.getByText("1 sur 4 terminée")).toBeTruthy();
    const finished = screen.getByRole("heading", { name: "Proposer 1 jeu à la wishlist" }).closest("li")!;
    expect(within(finished).getByText("Terminée")).toBeTruthy();
    expect(within(finished).queryByRole("link")).toBeNull();
    expect(screen.getAllByRole("link", { name: /Voir les soirées/ })[0].getAttribute("href")).toBe("/sessions");
    expect(screen.getByText("3 h")).toBeTruthy();
    expect(screen.getByText("2 j")).toBeTruthy();
    expect(screen.getByText("Encore 1 mission à terminer pour gagner 1 booster.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("semaine : palier 1 ouvert, palier 2 à atteindre, puis prêt", async () => {
    const two = [mission(1, 1), mission(1, 1), mission(0, 1)];
    await show({ daily: [], weekly: two, chests: chests("LOCKED", two, [1]) });
    const tiers = within(screen.getByRole("list", { name: "Paliers du coffre de la semaine" })).getAllByRole("listitem");
    expect(tiers.map((tier) => tier.textContent)).toEqual(["Palier 12 / 2 missionsOuvert", "Palier 22 / 3 missionsÀ atteindre"]);
    expect(screen.getByText("Encore 1 mission à terminer pour gagner le booster du palier 2.")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Coffre du jour" })).toBeNull(); // aucune mission du jour, aucun coffre
    cleanup();
    const three = [mission(1, 1), mission(1, 1), mission(1, 1)];
    await show({ daily: [], weekly: three, chests: chests("LOCKED", three) });
    expect(screen.getByText("2 boosters à récupérer.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Ouvrir le coffre/ })).toHaveLength(1);
  });

  it("jeu de cartes fermé : missions jouables, aucun coffre ni lien vers les boosters", async () => {
    await show({ daily: [mission(0, 1, "BOOSTER_OPENED", "Ouvrir 1 booster")], weekly: [mission(0, 1)], chests: { state: "disabled" } });
    expect(screen.getAllByRole("progressbar")).toHaveLength(2);
    expect(screen.queryByText(/coffre/i)).toBeNull();
    expect(screen.queryByRole("group")).toBeNull();
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/sessions"]);
  });
});
