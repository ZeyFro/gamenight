// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { seasonPassRewards, seasonPassTiers } from "@/lib/season-pass/rules";
import type { PassScreen } from "./reads";

const mocks = vi.hoisted(() => ({ user: vi.fn(), read: vi.fn(), claim: vi.fn(), refresh: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("./reads", () => ({ getSeasonPassScreen: mocks.read }));
vi.mock("./actions", () => ({ claimSeasonPassAction: mocks.claim }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (path: string) => { throw new Error(`REDIRECT ${path}`); },
  useRouter: () => ({ refresh: mocks.refresh }),
}));
import SeasonPassPage from "./page";

const pass = (points: number, claimed: number[] = [], tcg = true, name = "S2 · 2027"): PassScreen => ({
  season: { name, startAt: new Date("2027-03-31T22:00:00Z"), endAt: new Date("2027-06-30T22:00:00Z"), daysLeft: 12 },
  points, tier: Math.min(30, Math.floor(points / 30)), activity: { dailyMissions: 4, weeklyMissions: 1, validatedSessions: 0, floors: 0 },
  tiers: seasonPassTiers(points, 30, new Set(claimed), tcg, seasonPassRewards({ name })),
});
const show = async (data: PassScreen) => { mocks.read.mockResolvedValue({ state: "ok", ...data }); render(await SeasonPassPage()); };
const tile = (tier: number) => within(screen.getAllByRole("listitem").find((item) => within(item).queryByText(`Palier ${tier}`))!);

beforeEach(() => {
  for (const name of ["SEASON_PASS_ENABLED", "V6_ENABLED", "NEW_DESIGN_ENABLED"]) vi.stubEnv(name, "true");
  mocks.user.mockResolvedValue({ id: "u1" });
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("/pass", () => {
  it.each(["SEASON_PASS_ENABLED", "V6_ENABLED"])("%s éteint : page introuvable, sans lire la session", async (name) => {
    vi.stubEnv(name, "");
    await expect(SeasonPassPage()).rejects.toThrow("NOT_FOUND");
    expect(mocks.user).not.toHaveBeenCalled();
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("sans session ou sans adhésion : retour à l'accueil", async () => {
    mocks.user.mockResolvedValue(null);
    await expect(SeasonPassPage()).rejects.toThrow("REDIRECT /");
    mocks.user.mockResolvedValue({ id: "u1" });
    mocks.read.mockResolvedValue({ state: "not_member" });
    await expect(SeasonPassPage()).rejects.toThrow("REDIRECT /");
  });

  it("montre 30 paliers, la progression et l'état écrit de chacun", async () => {
    await show(pass(310, [1]));
    expect(screen.getAllByText(/^Palier \d+$/)).toHaveLength(30);
    expect(screen.getByRole("progressbar", { name: "Points vers le palier 11" }).getAttribute("aria-valuenow")).toBe("10");
    expect(screen.getByText("20 points", { selector: "p b" })).toBeTruthy();
    expect(tile(1).getByText("Récupéré")).toBeTruthy();
    expect(tile(2).getByRole("button", { name: "Récupérer le palier 2 : 10 fragments communs" })).toBeTruthy();
    expect(tile(10).getByText("Bientôt")).toBeTruthy();
    expect(tile(11).getByText("330 points")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Récupérer mes 8 récompenses" })).toBeTruthy();
  });

  it("cartes éteintes : boosters et fragments arrivent avec elles", async () => {
    await show(pass(310, [], false));
    expect(tile(2).getByText("Arrive avec les cartes")).toBeTruthy();
    expect(tile(10).getByText("Bientôt")).toBeTruthy();
  });

  it("saison 1 : les cosmétiques sont nommés, récupérables et cités dans le message", async () => {
    await show(pass(310, [], true, "S1 · 2026-2027"));
    expect(tile(20).getByText("Confettis (effet)")).toBeTruthy();
    expect(tile(30).getByText("Comète (aura)")).toBeTruthy();
    mocks.claim.mockResolvedValueOnce({ ok: true, rewards: [{ kind: "COSMETIC", itemId: "aura-compagnon" }] });
    fireEvent.click(tile(10).getByRole("button", { name: "Récupérer le palier 10 : Compagnon de saison (aura)" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Récupéré : Compagnon de saison (aura)."));
  });

  it("rien à récupérer, puis pass terminé : aucun bouton trompeur", async () => {
    await show(pass(0));
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    await show(pass(2_000, Array.from({ length: 30 }, (_, i) => i + 1)));
    expect(screen.getByText(/atteint tous les paliers/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("récupère un palier une seule fois malgré deux clics, puis tout, et résume les gains", async () => {
    await show(pass(100));
    let answer!: (value: unknown) => void;
    mocks.claim.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    const button = tile(3).getByRole("button");
    fireEvent.click(button);
    fireEvent.click(button);
    expect(mocks.claim.mock.calls).toEqual([[3]]);
    answer({ ok: true, rewards: [{ kind: "XP", amount: 50 }] });
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Récupéré : 50 XP."));
    expect(document.activeElement).toBe(screen.getByRole("status"));
    expect(mocks.refresh).toHaveBeenCalledOnce();

    mocks.claim.mockResolvedValueOnce({ ok: true, rewards: [{ kind: "BOOSTER", amount: 1 }, { kind: "FRAGMENTS", rarity: "COMMON", amount: 10 }, { kind: "BOOSTER", amount: 1 }, { kind: "FRAGMENTS", rarity: "COMMON", amount: 10 }] });
    fireEvent.click(screen.getByRole("button", { name: /Récupérer mes 3/ }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Récupéré : 2 boosters, 20 fragments communs."));
    expect(mocks.claim).toHaveBeenLastCalledWith(null);
  });

  it("refus ou coupure : le message s'affiche et on peut réessayer", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await show(pass(30));
    mocks.claim.mockResolvedValueOnce({ ok: false, reason: "refused", error: "Tu as déjà récupéré cette récompense." });
    fireEvent.click(tile(1).getByRole("button"));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Tu as déjà récupéré cette récompense."));
    mocks.claim.mockRejectedValueOnce(new Error("réseau"));
    fireEvent.click(tile(1).getByRole("button"));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/n’a pas répondu/));
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
