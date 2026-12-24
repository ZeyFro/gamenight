import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { wallClockNow } from "@/lib/wallclock";

/**
 * Accueil `/` — preuve d'intégration Postgres que les lectures lancées en
 * parallèle gardent le comportement d'avant : une soirée au vote échu est
 * clôturée AVANT l'affichage (jamais l'état d'avant), et la page se charge pour
 * un membre sans aucune soirée. Suite SKIPPÉE sans `TEST_DATABASE_URL`.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth, signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (location: string) => { throw new Error(`REDIRECT:${location}`); },
  notFound: () => { throw new Error("NOTFOUND"); },
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/components/PullToRefresh", () => ({ PullToRefresh: ({ children }: { children: ReactNode }) => children }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[home-reads] Postgres absent : tests de l'accueil SKIPPÉS.");

/** Texte visible de la page : rendu statique du résultat (les blocs sont des composants), balises retirées. */
function texts(node: unknown): string[] {
  return [renderToStaticMarkup(node as ReactElement).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")];
}

describe.skipIf(!TEST_DATABASE_URL)("accueil : lectures en parallèle, même comportement", () => {
  let db: import("@prisma/client").PrismaClient;
  let Home: (props: { searchParams: Promise<Record<string, string>> }) => Promise<unknown>;
  let communityId: string;
  let userId: string;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    Home = (await import("./page")).default as unknown as typeof Home;
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => { vi.useRealTimers(); });
  beforeEach(async () => {
    vi.unstubAllEnvs();
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("COMMUNITY_PICKER_ENABLED", "true");
    await db.$executeRawUnsafe('TRUNCATE "Card", "User", "Community" CASCADE');
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    communityId = (await db.community.create({ data: { slug: "default", name: "default", status: "ACTIVE", discordGuildId: "g-default" } })).id;
    userId = (await db.user.create({ data: { discordId: "me", discordName: "Moi", activeCommunityId: communityId } })).id;
    await db.membership.create({ data: { userId, communityId, status: "ACTIVE" } });
    auth.mockResolvedValue({ user: { discordId: "me", sessionCreatedAt: Date.now() - 1000 } });
  });

  it("membre sans soirée : la page se charge", async () => {
    const rendered = texts(await Home({ searchParams: Promise.resolve({}) })).join(" ");
    expect(rendered).toContain("Moi");
    // Quatre blocs seulement : ce soir (état vide), dispos, défi Tower, niveau.
    expect(rendered).toContain("Ce soir");
    expect(rendered).toContain("Qui est dispo ce soir");
    expect(rendered).toContain("Mon défi Tower");
    expect(rendered).toContain("Niveau 1 · Bronze");
    for (const gone of ["Statistiques du groupe", "Classement rapide", "Activité récente", "Dettes"]) {
      expect(rendered).not.toContain(gone);
    }
  });

  it("nouveau design : soirée, dispos et profil viennent de la base ; la soirée privée d'un autre reste invisible", async () => {
    vi.stubEnv("NEW_DESIGN_ENABLED", "true");
    const other = await db.user.create({ data: { discordId: "other", discordName: "Autre", activeCommunityId: communityId } });
    await db.membership.create({ data: { userId: other.id, communityId, status: "ACTIVE" } });
    const future = new Date(Date.now() + 3 * 24 * 3600_000);
    await db.session.create({ data: { name: "Soirée secrète", date: future, votingDeadline: future, status: "SCHEDULED", createdById: other.id, communityId } });
    const before = texts(await Home({ searchParams: Promise.resolve({}) })).join(" ");
    expect(before).toContain("On joue à quoi ?");
    expect(before).toContain("Aucune soirée prévue");
    expect(before).not.toContain("Soirée secrète");
    expect(before).not.toContain("Booster de la Tour");
    expect(before).toContain("Niveau 1 · Bronze");

    const mine = await db.session.create({ data: { name: "Ma soirée", date: new Date(future.getTime() + 3600_000), votingDeadline: future, status: "SCHEDULED", createdById: userId, communityId } });
    await db.sessionInvite.create({ data: { sessionId: mine.id, userId: other.id, invitedById: userId } });
    vi.stubEnv("TCG_ENABLED", "true");
    const after = texts(await Home({ searchParams: Promise.resolve({}) })).join(" ");
    expect(after).toContain("Ma soirée");
    expect(after).toContain("Organisée par toi · 2 participants");
    expect(after).toContain("Aucun booster en réserve");
    expect(after).not.toContain("Soirée secrète");
  });

  it("V6 : éteinte, HomeV5 ne change pas ; allumée, votes, heures et boutique viennent de la base sans rien créer", async () => {
    vi.stubEnv("NEW_DESIGN_ENABLED", "true");
    vi.stubEnv("WHO_PLAYS_TONIGHT_ENABLED", "true");
    vi.stubEnv("PLAYER_CLASSIFIEDS_ENABLED", "true");
    vi.stubEnv("MISSIONS_ENABLED", "true");
    vi.stubEnv("TCG_ENABLED", "true");
    vi.stubEnv("SHOP_ROTATION_ENABLED", "true");
    await db.shopOffer.deleteMany();
    const html = async () => renderToStaticMarkup(await Home({ searchParams: Promise.resolve({}) }) as ReactElement);
    const other = await db.user.create({ data: { discordId: "other", discordName: "Autre", activeCommunityId: communityId } });
    await db.membership.create({ data: { userId: other.id, communityId, status: "ACTIVE" } });
    const future = new Date(Date.now() + 3 * 24 * 3600_000);
    future.setUTCHours(21, 5, 0, 0);
    const secret = await db.session.create({ data: { name: "Soirée secrète", date: new Date(future.getTime() - 3600_000), votingDeadline: future, status: "VOTING", createdById: other.id, communityId } });
    const mine = await db.session.create({ data: { date: future, votingDeadline: future, status: "VOTING", createdById: userId, communityId } });
    for (const [name, sessionId, voters] of [["Jeu A", mine.id, [userId, other.id]], ["Jeu B", mine.id, [userId]], ["Jeu secret", secret.id, []]] as const) {
      const game = await db.game.create({ data: { name, source: "MANUAL", addedById: userId } });
      await db.proposal.create({ data: { sessionId, gameId: game.id, proposedById: userId, votes: { create: voters.map((id) => ({ userId: id })) } } });
    }
    expect(await html()).not.toContain("v6-page");

    vi.stubEnv("V6_ENABLED", "true");
    const page = await html();
    expect(page).toContain("v6-page");
    expect(page).toMatch(/<b>21<\/b>h 05/);
    expect(page.match(/aria-pressed="true"/g)).toHaveLength(2);
    expect(page).toMatch(/Jeu A.*?2 <small>voix/);
    expect(page).not.toMatch(/secret/);
    expect(page).toContain("Mon défi Tower");
    expect(page).toContain("Aucun booster en réserve");
    expect(page).toContain("Les cartes arrivent bientôt.");
    await db.card.create({ data: { code: "carte", name: "Carte", rarity: "COMMON" } });
    const withCard = await html();
    expect(withCard).toContain("Aucun booster à ouvrir");
    expect(withCard).not.toContain("Les cartes arrivent bientôt");
    expect(page).toContain("Découvre celles d’aujourd’hui");
    // Ni tirage de missions, ni publication de la boutique de la semaine : l'annonce attend qu'elle existe.
    expect(page).not.toContain("cette semaine");
    expect([await db.missionAssignment.count(), await db.shopOffer.count()]).toEqual([0, 0]);

    await db.session.update({ where: { id: mine.id }, data: { votingDeadline: new Date(Date.now() - 24 * 3600_000) } });
    const closed = await html();
    expect(closed).toContain("Vote terminé");
    expect(closed).not.toContain("aria-pressed");
  });

  it("soirée au vote échu : clôturée avant l'affichage, jamais « Vote en cours »", async () => {
    const session = await db.session.create({ data: {
      date: new Date(Date.now() - 2 * 3600_000), votingDeadline: new Date(Date.now() - 3 * 3600_000),
      status: "VOTING", createdById: userId, communityId,
    } });
    // B03 : une soirée SANS aucune proposition reste en vote (l'organisateur confirme l'annulation) ; la clôture automatique
    // se vérifie donc avec une proposition non jouable (aucun possesseur disponible), qui annule comme avant.
    const game = await db.game.create({ data: { name: "Jeu injouable", source: "MANUAL", addedById: userId, minPlayers: 4 } });
    await db.proposal.create({ data: { sessionId: session.id, gameId: game.id, proposedById: userId } });
    const rendered = texts(await Home({ searchParams: Promise.resolve({}) })).join(" ");
    expect((await db.session.findUniqueOrThrow({ where: { id: session.id } })).status).not.toBe("VOTING");
    expect(rendered).not.toContain("Vote en cours");
  });

  it("soirée du lendemain soir : n’est pas présentée comme une soirée de ce soir", async () => {
    await db.session.create({ data: {
      date: new Date(Date.now() + 48 * 3600_000), votingDeadline: new Date(Date.now() + 24 * 3600_000),
      status: "VOTING", createdById: userId, communityId,
    } });
    const rendered = texts(await Home({ searchParams: Promise.resolve({}) })).join(" ");
    expect(rendered).toContain("Ce soir");
    expect(rendered).toContain("Lancer maintenant");
    expect(rendered).toContain("Prochaine soirée");
    expect(rendered).toContain("Vote en cours");
  });

  it("soirée dans la fenêtre de ce soir : affichée avec son statut", async () => {
    // Figé à 20 h (Paris) aujourd'hui : la fenêtre se ferme en fin de nuit, « dans 2 h » en sortait donc vers 4 h du matin.
    const wall = wallClockNow();
    const evening = new Date(wall).setUTCHours(20, 0, 0, 0);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + evening - wall.getTime() });
    // Dates de soirée en heure murale de Paris, comme en base.
    await db.session.create({ data: {
      date: new Date(evening + 2 * 3600_000), votingDeadline: new Date(evening + 3600_000),
      status: "VOTING", createdById: userId, communityId,
    } });
    const rendered = texts(await Home({ searchParams: Promise.resolve({}) })).join(" ");
    expect(rendered).toContain("Vote en cours");
    expect(rendered).not.toContain("Lancer maintenant");
  });
});
