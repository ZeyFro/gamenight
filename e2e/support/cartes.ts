import { randomInt, randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import type { Locator, Page } from "@playwright/test";
import { loginWithDiscordId } from "./auth";
import { CARDS, seedRecetteCards } from "./cartes-catalogue.mjs";
import { BASE, expect, test as base } from "./fixtures";

export { expect };

const COMMUNITY = "recette-community";

/** De quoi acheter 3 boosters à 150 XP. */
export const START_XP = 500;
/** Avec les 4 doublons d'un booster, exactement le prix d'une carte Commune (10). */
export const START_FRAGMENTS = 6;

/** Même garde que `scripts/seed-recette.mjs` : base locale jetable seulement. */
function openLocalDatabase(): PrismaClient {
  const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "";
  if (!URL.canParse(url) || !["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
    throw new Error("Recette des cartes : TEST_DATABASE_URL doit désigner un PostgreSQL local.");
  }
  return new PrismaClient({ datasourceUrl: url });
}

export interface CardsMember {
  /** Ce que la base contient vraiment pour ce membre. */
  state: () => Promise<{
    boosters: number;
    xpBalance: number;
    fragments: number;
    cards: Record<string, number>;
    openings: number;
    dailyMissions: string[];
    chests: string[];
  }>;
  /** Un administrateur active une carte déjà importée. */
  activateUpcomingCard: () => Promise<void>;
}

async function createMember(db: PrismaClient): Promise<{ id: string; discordId: string }> {
  const discordId = `e2e-cartes-${randomUUID()}`;
  const user = await db.user.create({
    data: {
      discordId,
      discordName: "Collection Recette",
      activeCommunityId: COMMUNITY,
      onboardingCompleted: true,
      // Steam factice, comme `seed-recette.mjs` : sinon le panneau d'accueil recouvre les écrans. Partage d'activité éteint.
      steamId64: `76561180${String(randomInt(1e9)).padStart(9, "0")}`,
      steamPlayXpEnabled: false,
    },
    select: { id: true, discordId: true },
  });
  const owner = { userId: user.id, communityId: COMMUNITY };
  await db.weeklyAvailability.create({ data: { userId: user.id, dayOfWeek: 3, startTime: "20:00", endTime: "23:00" } });
  await db.membership.create({ data: { ...owner, role: "MEMBER", status: "ACTIVE" } });
  await db.communityMemberStats.create({ data: { ...owner, xpBalance: START_XP } });
  await db.fragmentBalance.create({ data: { ...owner, rarity: "COMMON", amount: START_FRAGMENTS } });
  return user;
}

async function readState(db: PrismaClient, userId: string) {
  const where = { userId, communityId: COMMUNITY };
  const [balance, stats, fragments, inventory, openings, missions, chests] = await Promise.all([
    db.boosterBalance.findFirst({ where }),
    db.communityMemberStats.findFirstOrThrow({ where }),
    db.fragmentBalance.findFirstOrThrow({ where: { ...where, rarity: "COMMON" } }),
    db.cardInventory.findMany({ where: { ...where, quantity: { gt: 0 } }, include: { card: true } }),
    db.boosterOpening.count({ where }),
    db.missionAssignment.findMany({ where: { ...where, scope: "DAILY" } }),
    db.boosterLedger.findMany({ where: { ...where, source: "MISSION_CHEST" } }),
  ]);
  return {
    boosters: balance?.count ?? 0,
    xpBalance: stats.xpBalance,
    fragments: fragments.amount,
    cards: Object.fromEntries(inventory.map(({ card, quantity }) => [card.name, quantity])),
    openings,
    // Triées : l'ordre du tirage des réserves varie, pas leur liste.
    dailyMissions: missions.map((mission) => `${mission.missionType} ${mission.progress}/${mission.target} ${mission.status}`).sort(),
    chests: chests.map((row) => row.sourceId.split(":")[0]),
  };
}

/**
 * `cardsMember` : un membre NEUF et connecté à chaque test, supprimé à la fin. Une relance ou une répétition repart donc toujours du
 * même point, sans reseed et sans partager la limite d'actions par minute. Sans partage Steam, doublon, wishlist à voter ni jeu possédé dans
 * la communauté, ses missions du jour sont toujours les mêmes : « Ouvrir 1 booster » et les deux réserves « disponibilité » et
 * « proposer un jeu » : le tirage des missions est lui aussi sans effet.
 */
export const test = base.extend<{ cardsMember: CardsMember }>({
  cardsMember: async ({ context }, provideFixture) => {
    const db = openLocalDatabase();
    try {
      await seedRecetteCards(db);
      const user = await createMember(db);
      try {
        await loginWithDiscordId(context, user.discordId, BASE);
        await provideFixture({
          state: () => readState(db, user.id),
          activateUpcomingCard: async () => {
            await db.card.update({ where: { code: CARDS.upcoming.code }, data: { active: true } });
          },
        });
      } finally {
        // Le jeu proposé à la wishlist pendant le parcours bloquerait la suppression du membre et changerait le tirage suivant.
        await db.gameWishlist.deleteMany({ where: { communityId: COMMUNITY, proposedById: user.id } });
        await db.game.deleteMany({ where: { addedById: user.id } });
        await db.user.delete({ where: { id: user.id } });
        await seedRecetteCards(db);
      }
    } finally {
      await db.$disconnect();
    }
  },
});

/** Un clic parti avant que React ait pris la page en main est perdu : on attend que le bouton soit branché. */
export async function whenInteractive(target: Locator): Promise<Locator> {
  await expect.poll(() => target.evaluate((element) => Object.keys(element).some((key) => key.startsWith("__reactProps$")))).toBe(true);
  return target;
}

export async function buyBooster(page: Page, xpLeft: number): Promise<void> {
  await (await whenInteractive(page.getByRole("button", { name: "Acheter pour 150 XP" }))).click();
  await expect(page.getByText(`Booster ajouté. Il te reste ${xpLeft} XP.`)).toBeVisible();
}
