// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { FactionStanding } from "@/lib/faction-war/rules";
import type { FactionWarScreen } from "@/lib/faction-war/service";

const mocks = vi.hoisted(() => ({ user: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("./reads", () => ({ getFactionWarScreen: mocks.read }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); }, redirect: (path: string) => { throw new Error(`REDIRECT ${path}`); } }));
import FactionsError from "./error";
import FactionsPage from "./page";

const row = (name: string, points: number, members: number, rank: number | null): FactionStanding => ({ teamId: name, name, color: "#ff0000", emblem: null, points, members, rank });
const war = (standings: FactionStanding[]) => ({ name: "Guerre de janvier 2027", endAt: new Date("2027-01-31T23:00:00Z"), daysLeft: 8, standings });
const base: FactionWarScreen = {
  teamsOpen: true, war: war([row("Alpha", 600, 2, 1), row("Beta", 1_000, 5, 2), row("Gamma", 100, 2, 3), row("Seul", 900, 1, null)]),
  family: { teamId: "Alpha", name: "Alpha", color: null, emblem: null }, me: { points: 210, today: 35, campPoints: 210, rank: 2, countsAt: null },
  camp: [{ userId: "a", name: "Zoé", avatar: null, points: 390, rank: 1, isMe: false }, { userId: "u1", name: "Max", avatar: null, points: 210, rank: 2, isMe: true }],
  sources: ["dailyMission", "validatedSession"], last: null, closing: false,
};
const show = async (change: Partial<FactionWarScreen> = {}) => { mocks.read.mockResolvedValue({ state: "ok", ...base, ...change }); render(await FactionsPage()); };

beforeEach(() => {
  for (const name of ["FACTION_WAR_ENABLED", "V6_ENABLED", "NEW_DESIGN_ENABLED"]) vi.stubEnv(name, "true");
  mocks.user.mockResolvedValue({ id: "u1" });
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("/factions", () => {
  it.each(["FACTION_WAR_ENABLED", "V6_ENABLED"])("%s éteint : page introuvable, sans lire la session", async (name) => {
    vi.stubEnv(name, "");
    await expect(FactionsPage()).rejects.toThrow("NOT_FOUND");
    expect(mocks.user).not.toHaveBeenCalled();
  });

  it("sans session ou sans adhésion : retour à l'accueil", async () => {
    mocks.user.mockResolvedValueOnce(null);
    await expect(FactionsPage()).rejects.toThrow("REDIRECT /");
    mocks.read.mockResolvedValue({ state: "not_member" });
    await expect(FactionsPage()).rejects.toThrow("REDIRECT /");
  });

  it("guerre en cours : corde entre les deux premières, ma part, mon rang, les autres familles", async () => {
    await show();
    expect(screen.getByRole("img", { name: "En tête : Alpha, 300 contre 200 pour Beta." })).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Points du jour" }).getAttribute("aria-valuenow")).toBe("35");
    expect(screen.getByText("2e de mon camp")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Autres familles classées" }).textContent).toContain("Gamma");
    expect(screen.getByText(/Pas encore en lice : Seul/)).toBeTruthy();
    expect(screen.getByText(/Encore 290 points pour « Pilier »/)).toBeTruthy();
    expect(screen.getAllByText("Atteint")).toHaveLength(2);
  });

  it("égalité", async () => {
    await show({ war: war([row("Alpha", 600, 2, 1), row("Beta", 900, 3, 1)]) });
    expect(screen.getByRole("img", { name: "Égalité entre Alpha et Beta." })).toBeTruthy();
  });

  it("une seule famille en lice, puis aucune", async () => {
    await show({ war: war([row("Alpha", 600, 2, 1)]) });
    expect(screen.getByText(/Il manque un adversaire/)).toBeTruthy();
    cleanup();
    await show({ war: war([]) });
    expect(screen.getByText(/Aucune famille n’est encore en lice/)).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("sans famille : lien vers les familles, aucun rang", async () => {
    await show({ family: null, camp: [], me: { points: 0, today: 0, campPoints: 0, rank: null, countsAt: null } });
    expect(screen.getByRole("link", { name: "Voir les familles" }).getAttribute("href")).toBe("/equipes");
    expect(screen.queryByText(/de mon camp/)).toBeNull();
  });

  it("arrivé depuis moins de 7 jours : la date où mes points compteront, ou « pas ce mois-ci »", async () => {
    const me = { points: 60, today: 10, campPoints: 0, rank: null };
    await show({ camp: [], me: { ...me, countsAt: new Date("2027-01-20T11:00:00Z") } });
    expect(screen.getByText(/dans le score de Alpha le 20 janvier à 12:00, après 7 jours/)).toBeTruthy();
    cleanup();
    await show({ camp: [], me: { ...me, countsAt: new Date("2027-02-03T11:00:00Z") } });
    expect(screen.getByText(/n’entreront pas dans son score ce mois-ci/)).toBeTruthy();
  });

  it("pas encore commencée, puis terminée avec ma distinction, puis en attente de clôture, puis familles fermées", async () => {
    await show({ war: null });
    expect(screen.getByText(/première guerre n’a pas encore commencé/)).toBeTruthy();
    cleanup();
    await show({ war: null, last: { name: "Guerre de décembre 2026", standings: [row("Alpha", 600, 2, 1), row("Beta", 400, 2, 2)], reward: { points: 510, tier: 3, won: true } } });
    expect(screen.getByRole("heading", { name: "Guerre de décembre 2026 · terminée" })).toBeTruthy();
    expect(screen.getByText("Vainqueur")).toBeTruthy();
    expect(screen.getByText("Pilier")).toBeTruthy();
    cleanup();
    await show({ closing: true });
    expect(screen.getByText(/résultat arrive bientôt/)).toBeTruthy();
    cleanup();
    await show({ teamsOpen: false, war: null });
    expect(screen.getByText(/pas ouvertes sur ce serveur/)).toBeTruthy();
  });

  it("erreur : message clair et bouton qui relance", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const reset = vi.fn();
    render(<FactionsError error={new Error("base")} reset={reset} />);
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(reset).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
