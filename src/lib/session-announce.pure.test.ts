import { describe, expect, it } from "vitest";
import { resolveAnnounceRendering, resolveInvitedCandidates, resolveLeadingProposal } from "./session-announce";

/**
 * Bug remonté (test réel Discord, 26/09) — `resolveInvitedCandidates`
 * (fonction pure, extraite de `resolveAnnounceRendering`/`resolveThreadReminder`)
 * sélectionne les candidats aux mentions d'une soirée encore VOTING : les
 * invités `ACTIVE`, dédupliqués, jamais le créateur. Tourne sans
 * `TEST_DATABASE_URL` (voir `session-announce.integration.test.ts` pour le
 * scénario bout en bout, DB réelle).
 */
describe("resolveInvitedCandidates", () => {
  function invite(userId: string, status: "ACTIVE" | "REVOKED") {
    return { status, user: { id: userId } };
  }

  it("ne retient que les invitations ACTIVE, jamais les REVOKED", () => {
    const result = resolveInvitedCandidates(
      [invite("actif", "ACTIVE"), invite("revoque", "REVOKED")],
      "createur"
    );
    expect(result.map((u) => u.id)).toEqual(["actif"]);
  });

  it("exclut toujours le créateur, même s'il figure dans les invités passés (défense en profondeur — ne devrait jamais arriver en pratique)", () => {
    const result = resolveInvitedCandidates(
      [invite("createur", "ACTIVE"), invite("invite-1", "ACTIVE")],
      "createur"
    );
    expect(result.map((u) => u.id)).toEqual(["invite-1"]);
  });

  it("déduplique un même utilisateur apparaissant plusieurs fois", () => {
    const result = resolveInvitedCandidates(
      [invite("invite-1", "ACTIVE"), invite("invite-1", "ACTIVE")],
      "createur"
    );
    expect(result.map((u) => u.id)).toEqual(["invite-1"]);
  });

  it("aucun invité ACTIVE (tous révoqués, ou aucune invitation) → liste vide", () => {
    expect(resolveInvitedCandidates([invite("revoque", "REVOKED")], "createur")).toEqual([]);
    expect(resolveInvitedCandidates([], "createur")).toEqual([]);
  });
});

/**
 * Embed « Soirée » — jeu décidé (titre + image déjà en base) ou vote encore
 * ouvert (jeu en tête + voix + image, sinon texte générique inchangé).
 * `resolveAnnounceRendering`/`resolveLeadingProposal` sont des fonctions
 * pures pour les branches VOTING/SCHEDULED/DONE (aucun accès DB) — tourne
 * sans `TEST_DATABASE_URL`, contrairement à la branche CANCELLED (couverte
 * par `session-announce.integration.test.ts`).
 */
describe("resolveLeadingProposal", () => {
  function proposal(gameId: string, name: string, coverUrl: string | null, voteCount: number, createdAt: Date) {
    return {
      game: { id: gameId, name, coverUrl },
      votes: Array.from({ length: voteCount }, () => ({})),
      createdAt,
    };
  }

  it("aucune proposition → pas de jeu en tête", () => {
    expect(resolveLeadingProposal([])).toBeNull();
  });

  it("des propositions mais aucun vote (égalité à 0) → pas de jeu en tête (texte générique conservé)", () => {
    const result = resolveLeadingProposal([
      proposal("g1", "Valheim", "https://example.com/valheim.jpg", 0, new Date("2026-01-01")),
      proposal("g2", "Factorio", null, 0, new Date("2026-01-02")),
    ]);
    expect(result).toBeNull();
  });

  it("un jeu avec au moins un vote → en tête avec son nombre de voix et son image", () => {
    const result = resolveLeadingProposal([
      proposal("g1", "Valheim", "https://example.com/valheim.jpg", 2, new Date("2026-01-01")),
      proposal("g2", "Factorio", null, 1, new Date("2026-01-02")),
    ]);
    expect(result).toEqual({ game: { id: "g1", name: "Valheim", coverUrl: "https://example.com/valheim.jpg" }, votes: 2 });
  });

  it("égalité entre deux jeux à voix égales → premier proposé retenu (règle déterministe)", () => {
    const result = resolveLeadingProposal([
      proposal("g1", "Valheim", null, 2, new Date("2026-01-01")),
      proposal("g2", "Factorio", null, 2, new Date("2026-01-02")),
    ]);
    expect(result?.game.name).toBe("Valheim");
  });
});

describe("resolveAnnounceRendering — embed « Soirée »", () => {
  function baseSession(overrides: Record<string, unknown>) {
    return {
      id: "session-1",
      name: null,
      date: new Date("2026-12-25T20:00:00Z"),
      votingDeadline: new Date("2026-12-24T20:00:00Z"),
      status: "VOTING",
      decidedGameId: null,
      createdById: "createur",
      attendanceCapacity: null,
      seats: [],
      invites: [],
      proposals: [],
      ...overrides,
    } as never;
  }

  it("vote ouvert sans aucun vote → texte générique inchangé, aucune image", async () => {
    const session = baseSession({
      proposals: [
        { game: { id: "g1", name: "Valheim", coverUrl: "https://example.com/valheim.jpg" }, votes: [] },
      ],
    });
    const rendering = await resolveAnnounceRendering(session);
    expect(rendering.embed.thumbnail).toBeUndefined();
    expect(rendering.embed.fields?.some((f) => f.name === "Jeu")).toBe(false);
  });

  it("vote ouvert avec des voix → jeu en tête + voix + image en tête de l'embed", async () => {
    const session = baseSession({
      proposals: [
        { game: { id: "g1", name: "Valheim", coverUrl: "https://example.com/valheim.jpg" }, votes: [{}, {}] },
        { game: { id: "g2", name: "Factorio", coverUrl: null }, votes: [{}] },
      ],
    });
    const rendering = await resolveAnnounceRendering(session);
    expect(rendering.embed.thumbnail).toEqual({ url: "https://example.com/valheim.jpg" });
    expect(rendering.embed.fields?.[0]).toEqual({ name: "Jeu", value: "Valheim en tête — 2 voix", inline: true });
  });

  it("rappel (MP) : le texte porte le libellé, l'embed ne répète pas le champ Jeu (miniature du même meneur, égalité comprise)", async () => {
    const session = baseSession({
      proposals: [
        { game: { id: "g1", name: "Valheim", coverUrl: "https://example.com/valheim.jpg" }, votes: [{}, {}] },
        { game: { id: "g2", name: "Palworld", coverUrl: "https://example.com/palworld.jpg" }, votes: [{}, {}] },
      ],
    });
    const rendering = await resolveAnnounceRendering(session, { includeLeadingGameField: false });
    expect(rendering.embed.fields?.some((f) => f.name === "Jeu")).toBe(false);
    expect(rendering.embed.thumbnail).toEqual({ url: "https://example.com/valheim.jpg" });
  });

  it("jeu décidé avec image en base → titre = nom du jeu, image affichée", async () => {
    const session = baseSession({
      status: "SCHEDULED",
      decidedGameId: "g1",
      proposals: [
        { gameId: "g1", game: { id: "g1", name: "Valheim", coverUrl: "https://example.com/valheim.jpg" }, votes: [{ user: { id: "u1" } }] },
      ],
    });
    const rendering = await resolveAnnounceRendering(session);
    expect(rendering.embed.title).toBe("🎮 Soirée validée : Valheim");
    expect(rendering.embed.thumbnail).toEqual({ url: "https://example.com/valheim.jpg" });
  });

  it("jeu décidé SANS image stockée en base → ne plante pas, aucune miniature", async () => {
    const session = baseSession({
      status: "SCHEDULED",
      decidedGameId: "g1",
      proposals: [
        { gameId: "g1", game: { id: "g1", name: "Factorio", coverUrl: null }, votes: [{ user: { id: "u1" } }] },
      ],
    });
    const rendering = await resolveAnnounceRendering(session);
    expect(rendering.embed.title).toBe("🎮 Soirée validée : Factorio");
    expect(rendering.embed.thumbnail).toBeUndefined();
  });
});
