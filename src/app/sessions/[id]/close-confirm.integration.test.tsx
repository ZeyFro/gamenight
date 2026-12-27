import { isValidElement, type ReactNode } from "react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmSubmitButton } from "@/components/sessions/ConfirmSubmitButton";

/** #1226 : « Clôturer le vote maintenant » prévient avant d'annuler la soirée. Suite SKIPPÉE sans `TEST_DATABASE_URL`. */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

const { currentUser } = vi.hoisted(() => ({ currentUser: vi.fn() }));

vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn(), useRouter: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: currentUser }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : ({} as unknown) };
});

if (!TEST_DATABASE_URL) {
  console.warn("[close-confirm.integration.test] TEST_DATABASE_URL absente - suite SKIPPÉE.");
}

/** Message de confirmation du bouton de clôture, ou `null` s'il envoie sans prévenir. */
function closeWarning(node: ReactNode): string | null {
  if (Array.isArray(node)) return node.map(closeWarning).find((m) => m !== null) ?? null;
  if (!isValidElement<{ children?: ReactNode; message?: string }>(node)) return null;
  if (node.type === ConfirmSubmitButton && node.props.children === "Clôturer le vote maintenant") return node.props.message!;
  return closeWarning(node.props.children);
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

/** Texte rendu (chaînes JSX concaténées). */
function textOf(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  return isValidElement<{ children?: ReactNode }>(node) ? textOf(node.props.children) : "";
}

describe.skipIf(!TEST_DATABASE_URL)("clôture manuelle du vote : confirmation avant annulation", () => {
  let db: import("@prisma/client").PrismaClient;
  let Page: typeof import("./page").default;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as import("@prisma/client").PrismaClient;
    Page = (await import("./page")).default;
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  let communityId: string;
  let creatorId: string;
  beforeEach(async () => {
    await db.$executeRawUnsafe(`TRUNCATE "Vote", "Proposal", "Session", "UserGame", "Game", "User", "Community" CASCADE`);
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    communityId = (await db.community.create({ data: { slug: "default", name: "default", status: "ACTIVE" } })).id;
    const user = await db.user.create({ data: { discordId: "orga", discordName: "orga" } });
    await db.membership.create({ data: { userId: user.id, communityId, status: "ACTIVE", role: "MEMBER" } });
    creatorId = user.id;
    currentUser.mockResolvedValue(user);
  });

  /** #1235 : 0 vote, deux jeux jouables — le clic doit mener à la carte « Retenir ». */
  it("personne n'a voté : la clôture renvoie vers le choix du jeu, ou dit qu'aucun jeu n'est proposé", async () => {
    const { closeSessionAction } = await import("@/app/sessions/actions/session-lifecycle");
    const { redirect } = await import("next/navigation");
    for (const [games, pending] of [[2, "choose_game"], [0, "confirm_cancel"]] as const) {
      const id = await seed(games, 0); // 0 joueur requis : jouable sans vote ni disponibilité.
      vi.mocked(redirect).mockClear();
      await closeSessionAction(form({ sessionId: id }));
      expect(redirect).toHaveBeenCalledWith(`/sessions/${id}?cloture=${pending}`);
      const page = await Page({ params: Promise.resolve({ id }), searchParams: Promise.resolve({ cloture: pending }) });
      const text = textOf(page);
      if (games) expect(text).toContain("Retenir jeu-0");
      if (games) expect(text).toContain("Retenir jeu-1");
      else expect(text).toContain("Aucun jeu n’est proposé");
      expect((await db.session.findUniqueOrThrow({ where: { id } })).status).toBe("VOTING");
    }
  });

  it("n'annule pas depuis une page qui n'avait pas prévenu, puis annule après confirmation", async () => {
    const { closeSessionAction } = await import("@/app/sessions/actions/session-lifecycle");
    const id = await seed(1, 2, true);
    await closeSessionAction(form({ sessionId: id }));
    expect((await db.session.findUniqueOrThrow({ where: { id } })).status).toBe("VOTING");
    await closeSessionAction(form({ sessionId: id, confirmAnnulation: "1" }));
    expect((await db.session.findUniqueOrThrow({ where: { id } })).status).toBe("CANCELLED");
  });

  /** `voted` : l'organisateur vote, il est donc compté comme joueur. */
  async function warningFor(games: number, minPlayers: number, voted = false) {
    const id = await seed(games, minPlayers, voted);
    return closeWarning(await Page({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }));
  }

  async function seed(games: number, minPlayers: number, voted = false) {
    const session = await db.session.create({
      data: { date: new Date("2099-06-06T20:00:00Z"), createdById: creatorId, communityId },
    });
    for (let i = 0; i < games; i++) {
      const game = await db.game.create({
        data: { name: `jeu-${i}`, source: "MANUAL", minPlayers, addedById: creatorId },
      });
      await db.userGame.create({ data: { userId: creatorId, gameId: game.id } });
      const proposal = await db.proposal.create({ data: { sessionId: session.id, gameId: game.id, proposedById: creatorId } });
      if (voted) await db.vote.create({ data: { proposalId: proposal.id, userId: creatorId } });
    }
    return session.id;
  }

  it("prévient quand aucun jeu proposé n'a assez de joueurs", async () => {
    expect(await warningFor(1, 2)).toContain("annulera définitivement la soirée");
  });

  it("clôture en un clic quand un jeu est jouable ou qu'aucun jeu n'est proposé", async () => {
    expect(await warningFor(1, 1, true)).toBeNull();
    expect(await warningFor(0, 1)).toBeNull();
  });
});
