import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  resolveActiveCommunityId: vi.fn(),
  getMemberStats: vi.fn(),
  findUnique: vi.fn(),
  getTowerPersonalProgress: vi.fn(),
}));

vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/community-isolation", () => ({ resolveActiveCommunityId: mocks.resolveActiveCommunityId }));
vi.mock("@/lib/member-stats", () => ({ getMemberStats: mocks.getMemberStats }));
vi.mock("@/lib/prisma", () => ({ prisma: { community: { findUnique: mocks.findUnique } } }));
vi.mock("@/lib/tower-personal-progress", () => ({ getTowerPersonalProgress: mocks.getTowerPersonalProgress }));

import AscensionPage from "./page";
import { TOWER_FLOORS_RESET_NOTICE } from "@/lib/launch-texts";
import { RANKS, xpForLevel } from "@/lib/xp";

it("uses only the active community's XP, not the historical User total", async () => {
  mocks.getCurrentUser.mockResolvedValue({ id: "user-1", xpTotal: 5_000 });
  mocks.resolveActiveCommunityId.mockResolvedValue("community-1");
  mocks.getMemberStats.mockResolvedValue({ xpTotal: 0, xpLifetime: 0 });
  mocks.findUnique.mockResolvedValue({ towerLevelsPerFloor: 10 });
  mocks.getTowerPersonalProgress.mockResolvedValue({ status: "DISABLED" });

  const html = renderToStaticMarkup(await AscensionPage());

  expect(mocks.getMemberStats).toHaveBeenCalledWith("user-1", "community-1");
  expect(html).toContain("Niveau 1 · Bronze");
  expect(html).not.toContain("Étage 1");
});

async function renderAscension() {
  mocks.getCurrentUser.mockResolvedValue({ id: "user-1", xpTotal: 5_000 });
  mocks.resolveActiveCommunityId.mockResolvedValue("community-1");
  mocks.getMemberStats.mockResolvedValue({ xpTotal: 0, xpLifetime: 0 });
  mocks.findUnique.mockResolvedValue({ towerLevelsPerFloor: 10 });
  mocks.getTowerPersonalProgress.mockResolvedValue({ status: "DISABLED" });
  return renderToStaticMarkup(await AscensionPage());
}

describe("point 6 (16/12) : seuils XP et Tower sur /ascension", () => {
  function baseMocks() {
    mocks.getCurrentUser.mockResolvedValue({ id: "user-1", xpTotal: 5_000 });
    mocks.resolveActiveCommunityId.mockResolvedValue("community-1");
    mocks.getMemberStats.mockResolvedValue({ xpTotal: 0, xpLifetime: 0 });
    mocks.findUnique.mockResolvedValue({ towerLevelsPerFloor: 10 });
  }

  it("affiche les vrais seuils XP (Bronze, Argent 4, Or 10, Platine 20, Diamant 35, Légende 60)", async () => {
    baseMocks();
    mocks.getTowerPersonalProgress.mockResolvedValue({ status: "DISABLED" });

    const html = renderToStaticMarkup(await AscensionPage());

    expect(html).toContain("Bronze");
    expect(html).toContain("Argent");
    expect(html).toContain("Niveau 4+");
    expect(html).toContain("Or");
    expect(html).toContain("Niveau 10+");
    expect(html).toContain("Platine");
    expect(html).toContain("Niveau 20+");
    expect(html).toContain("Diamant");
    expect(html).toContain("Niveau 35+");
    expect(html).toContain("Légende");
    expect(html).toContain("Niveau 60+");
  });

  it("affiche les vrais seuils Tower (Ranker 15 étages, High Ranker 50 étages + 5 défis saison)", async () => {
    baseMocks();
    mocks.getTowerPersonalProgress.mockResolvedValue({
      status: "PROGRESS",
      floorsClimbed: "5",
      completedSeasons: 0,
      seasonChallenges: 0,
      rank: "Régulier",
      next: { rank: "Ranker", floorsMissing: "10", challengesMissing: 0 },
    });

    const html = renderToStaticMarkup(await AscensionPage());

    expect(html).toContain("15 étages gagnés");
    expect(html).toContain("50 étages gagnés + 5 défis validés sur la saison en cours");
  });

  it("joueur sous le premier seuil Tower : affiche ce qu'il manque pour Ranker", async () => {
    baseMocks();
    mocks.getTowerPersonalProgress.mockResolvedValue({
      status: "PROGRESS",
      floorsClimbed: "5",
      completedSeasons: 0,
      seasonChallenges: 0,
      rank: "Régulier",
      next: { rank: "Ranker", floorsMissing: "10", challengesMissing: 0 },
    });

    const html = renderToStaticMarkup(await AscensionPage());

    expect(html).toContain("Prochain rang, Ranker : il reste 10 étages.");
  });

  it("joueur au dernier palier Grande Famille : nextTowerRankStep renvoie null, le rang maximal est annoncé", async () => {
    baseMocks();
    mocks.getTowerPersonalProgress.mockResolvedValue({
      status: "PROGRESS",
      floorsClimbed: "150",
      completedSeasons: 1,
      seasonChallenges: 6,
      rank: "Grande Famille",
      next: null,
    });

    const html = renderToStaticMarkup(await AscensionPage());

    expect(html).toContain("Tu as atteint le rang le plus élevé.");
  });

  it("Tower indisponible (fonction éteinte ou aucune communauté) : message explicite, aucun identifiant Discord exposé", async () => {
    baseMocks();
    mocks.getTowerPersonalProgress.mockResolvedValue({ status: "DISABLED" });

    const html = renderToStaticMarkup(await AscensionPage());

    expect(html).toContain("Les défis The Tower ne sont pas ouverts pour toi pour l’instant");
    expect(html).not.toContain("discordId");
    expect(html).not.toContain("user-1");
  });
});

describe("phrase décidée le 18/11 sur les étages (V3-12)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("éteint : la phrase est absente", async () => {
    expect(await renderAscension()).not.toContain("repartent de zéro");
  });

  it("allumé : la phrase exacte apparaît une seule fois, sous le niveau d’XP, le reste du rendu est inchangé", async () => {
    const off = await renderAscension();
    vi.stubEnv("LAUNCH_TEXTS_ENABLED", "true");
    const on = await renderAscension();
    expect(on.split(TOWER_FLOORS_RESET_NOTICE)).toHaveLength(2);
    expect(on.indexOf("Niveau 1 · Bronze")).toBeLessThan(on.indexOf(TOWER_FLOORS_RESET_NOTICE));
    expect(on.replace(`<p class="mt-2 text-xs text-muted">${TOWER_FLOORS_RESET_NOTICE}</p>`, "")).toBe(off);
  });
});

describe("retour audit 18/12 : /ascension lisible", () => {
  async function render() {
    mocks.getCurrentUser.mockResolvedValue({ id: "user-1", xpTotal: 0 });
    mocks.resolveActiveCommunityId.mockResolvedValue("community-1");
    mocks.getMemberStats.mockResolvedValue({ xpTotal: 0, xpLifetime: 0 });
    mocks.getTowerPersonalProgress.mockResolvedValue({
      status: "PROGRESS",
      floorsClimbed: "5",
      completedSeasons: 0,
      seasonChallenges: 0,
      rank: "Régulier",
      next: { rank: "Ranker", floorsMissing: "10", challengesMissing: 0 },
    });
    return renderToStaticMarkup(await AscensionPage());
  }

  it("n'affiche aucun texte technique (noms de classes ou de clés internes)", async () => {
    const html = await render();
    const text = html.replace(/<[^>]*>/g, " ");
    expect(text).not.toMatch(/colorClass|ringClass|dans le code|ring-|text-amber|bg-/);
    expect(html).not.toMatch(/(aria-label|title)="[^"]*(colorClass|ringClass)/);
  });

  it("affiche l'XP cumulée requise par grade, tirée de xpForLevel", async () => {
    const html = await render();
    for (const rank of RANKS) {
      const total = xpForLevel(rank.minLevel).toLocaleString("fr-FR");
      expect(html).toContain(`Niveau ${rank.minLevel}+ · ${total} XP au total`);
    }
    expect(html).toContain("Niveau 4+ · 450 XP au total".replace("&nbsp;", "\u202f"));
  });

  it("sépare les grades XP des rangs The Tower en deux sections titrées", async () => {
    const html = await render();
    expect(html).toContain("Grades XP");
    expect(html).toContain("Rangs The Tower");
    expect(html.indexOf("Grades XP")).toBeLessThan(html.indexOf("Rangs The Tower"));
    const xpSection = html.slice(html.indexOf('aria-labelledby="xp-grades-title"'), html.indexOf('aria-labelledby="tower-progress-title"'));
    expect(xpSection).not.toContain("Ranker");
    expect(xpSection).not.toContain("Irrégulier");
  });
});
