import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const H = 3_600_000;
const assignedAt = new Date("2026-11-27T13:49:00Z");
const expiresAt = new Date(assignedAt.getTime() + 48 * H);
const mocks = vi.hoisted(() => ({ state: vi.fn() }));

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: vi.fn().mockResolvedValue({ id: "user-1" }) }));
vi.mock("@/lib/community-isolation", () => ({ resolveActiveCommunityId: vi.fn().mockResolvedValue("community-1") }));
vi.mock("@/lib/member-stats", () => ({ getMemberStats: vi.fn().mockResolvedValue({ xpTotal: 0, xpLifetime: 0 }) }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    community: { findUnique: vi.fn().mockResolvedValue({ name: "The Tower", towerLevelsPerFloor: 10, towerChallengesEnabled: true, communityTeamsEnabled: false, discordGuildId: null }) },
    membership: { findUnique: vi.fn().mockResolvedValue({ status: "ACTIVE", role: "MEMBER" }) },
    user: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));
vi.mock("@/lib/tower-challenges", () => ({
  getTowerChallengeAppealableAttempts: vi.fn().mockResolvedValue({ status: "DISABLED" }),
  getTowerChallengeStaffQueue: vi.fn().mockResolvedValue({ status: "FORBIDDEN" }),
  getTowerChallengeOwnAppeals: vi.fn().mockResolvedValue({ status: "DISABLED" }),
  getTowerChallengeState: mocks.state,
  getTowerSeasonLeaderboard: vi.fn().mockResolvedValue({ status: "DISABLED" }),
  getTowerTeamDailyStates: vi.fn().mockResolvedValue({ status: "DISABLED" }),
}));
vi.mock("@/lib/tower-challenge-replacement", () => ({ getTowerReplacementOffer: vi.fn().mockResolvedValue({ status: "NONE" }) }));
vi.mock("@/lib/tower-proof-review", () => ({ getTowerReviewState: vi.fn().mockResolvedValue({ status: "DISABLED" }) }));
vi.mock("@/lib/tower-personal-progress", () => ({ getTowerPersonalProgress: vi.fn().mockResolvedValue({ status: "DISABLED" }) }));
vi.mock("./actions", () => ({ replaceTowerChallengeAction: vi.fn(), addTowerProofImageAction: vi.fn(), removeTowerProofImageAction: vi.fn(), sendTowerProofAction: vi.fn() }));
vi.mock("@/app/tower/actions", () => ({ addTowerProofImageAction: vi.fn(), removeTowerProofImageAction: vi.fn(), sendTowerProofAction: vi.fn() }));
vi.mock("@/components/tower/TowerChallengeAppealForm", () => ({ TowerChallengeAppealForm: () => null }));

import TowerPage from "./page";

const attempt = {
  id: "a1", title: "La recette inventée", instructions: "Invente une recette.", rewardFloors: 1, status: "ASSIGNED", assignedAt, expiresAt,
  allowsPastProof: false, proofCode: "TWR-1234", category: null,
};

async function renderAt(iso: string) {
  vi.setSystemTime(new Date(iso));
  mocks.state.mockResolvedValue({ status: "STATE", floor: "1", attempts: [attempt] });
  return renderToStaticMarkup(await TowerPage({ searchParams: Promise.resolve({}) }));
}

describe("/tower : un défi solo ASSIGNED dont l'échéance est dépassée n'est plus présenté comme actif", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); });
  afterEach(() => { vi.useRealTimers(); });

  it("avant l'échéance : « À réaliser », code de preuve et échéance", async () => {
    const html = await renderAt(new Date(expiresAt.getTime() - 1000).toISOString());
    expect(html).toContain("À réaliser");
    expect(html).toContain("Code de preuve");
    expect(html).toContain("Échéance :");
    expect(html).not.toContain("Expiré");
  });

  it("après l'échéance : « Expiré », plus de code de preuve, message du prochain défi (règle de 12 h)", async () => {
    const html = await renderAt(new Date(expiresAt.getTime() + 7 * H).toISOString());
    expect(html).toContain("Expiré");
    expect(html).not.toContain("À réaliser");
    expect(html).not.toContain("Code de preuve");
    // A21 : le défi expiré reste VISIBLE sur /tower, avec son titre et le mot « Expiré ».
    expect(html).toContain("La recette inventée");
    expect(html).toContain("Expiré le");
    expect(html).not.toContain("Échu le");
    // Aucun bouton de dépôt de preuve pour un défi expiré.
    expect(html).not.toContain("Déposer une preuve");
    expect(html).toContain("Ton prochain défi est disponible");
    expect(html).toContain("plus aucune preuve ne peut être déposée");
  });
});

// #1195 : sans colonne `minmax(0, 1fr)` ni `min-w-0`, le champ de fichier d'un défi en cours élargissait la page (392 px).
describe("/tower sur téléphone avec un défi en cours", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true"); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

  it("la grille et ses cartes peuvent rétrécir, le champ de fichier aussi", async () => {
    const html = await renderAt(new Date(expiresAt.getTime() - 1000).toISOString());
    expect(html).toMatch(/class="grid grid-cols-1 [^"]*" aria-label="Défis en cours"/);
    expect(html.split('aria-label="Défis en cours"')[1]).toContain("min-w-0 flex-col gap-3");
    expect(html).toMatch(/<input type="file"[^>]*class="[^"]*w-full min-w-0/);
  });
});
