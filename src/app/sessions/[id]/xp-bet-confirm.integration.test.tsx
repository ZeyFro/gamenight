import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { XpBetForm } from "@/components/XpBetForm";

/** #1236 : un pari posé se voit, et un second pari est refusé à voix haute. Suite SKIPPÉE sans `TEST_DATABASE_URL`. */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

const { currentUser } = vi.hoisted(() => ({ currentUser: vi.fn() }));

vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn(), useRouter: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: currentUser }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const url = process.env.TEST_DATABASE_URL; // l'import statique de XpBetForm charge ce mock avant les constantes du fichier.
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : ({} as unknown) };
});

if (!TEST_DATABASE_URL) {
  console.warn("[xp-bet-confirm.integration.test] TEST_DATABASE_URL absente - suite SKIPPÉE.");
}

type BetProps = Parameters<typeof XpBetForm>[0];
function betProps(node: ReactNode): BetProps | null {
  if (Array.isArray(node)) return node.map(betProps).find((p) => p !== null) ?? null;
  if (!isValidElement<{ children?: ReactNode }>(node)) return null;
  if (node.type === XpBetForm) return node.props as unknown as BetProps;
  return betProps(node.props.children);
}

describe.skipIf(!TEST_DATABASE_URL)("paris d'XP : le pari posé est confirmé", () => {
  let db: import("@prisma/client").PrismaClient;
  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as import("@prisma/client").PrismaClient;
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe(`TRUNCATE "XpBet", "Vote", "Proposal", "Session", "Game", "User", "Community" CASCADE`);
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
  });

  it("remplace le formulaire par « Pari enregistré » et refuse le second pari avec un message", async () => {
    const communityId = (await db.community.create({ data: { slug: "default", name: "default", status: "ACTIVE" } })).id;
    const [voter, target] = await Promise.all(
      ["orga", "Melah"].map(async (name) => {
        const user = await db.user.create({ data: { discordId: name, discordName: name } });
        await db.membership.create({ data: { userId: user.id, communityId, status: "ACTIVE", role: "MEMBER" } });
        await db.communityMemberStats.create({ data: { userId: user.id, communityId, xpBalance: 100, xpTotal: 100 } });
        return user;
      })
    );
    currentUser.mockResolvedValue(voter);
    const game = await db.game.create({ data: { name: "jeu", source: "MANUAL", addedById: voter.id } });
    const session = await db.session.create({
      data: { date: new Date("2099-06-06T20:00:00Z"), createdById: voter.id, communityId, status: "SCHEDULED", decidedGameId: game.id },
    });
    await db.sessionInvite.create({ data: { sessionId: session.id, userId: target.id, invitedById: voter.id } });
    const proposal = await db.proposal.create({ data: { sessionId: session.id, gameId: game.id, proposedById: voter.id } });
    for (const user of [voter, target]) await db.vote.create({ data: { proposalId: proposal.id, userId: user.id } });

    const { placeBetAction } = await import("@/app/sessions/actions/predictions");
    const form = new FormData();
    form.set("sessionId", session.id);
    form.set("targetUserId", target.id);
    form.set("amount", "10");
    expect(await placeBetAction(form)).toEqual({ ok: true });
    expect(await placeBetAction(form)).toEqual({ ok: false, error: "refused" });
    expect(await db.xpBet.count()).toBe(1);

    const Page = (await import("./page")).default;
    const props = betProps(await Page({ params: Promise.resolve({ id: session.id }), searchParams: Promise.resolve({}) }));
    const html = renderToStaticMarkup(<XpBetForm {...props!} />);
    expect(html).toContain("Pari enregistré : 10 XP sur Melah.");
    expect(html).not.toContain("Parier");
  });
});
