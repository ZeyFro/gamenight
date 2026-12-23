/**
 * Données de la recette automatisée — base PostgreSQL JETABLE uniquement.
 *
 * Garde absolue : refuse de tourner si `DATABASE_URL` ne pointe pas sur la
 * boucle locale. Aucune connexion Neon, aucune donnée de Production, aucun
 * compte Discord réel (les `discordId` commencent par `e2e-` et n'existent
 * pas sur le serveur).
 *
 * Idempotent : chaque ligne est un upsert par clé stable, donc rejouable
 * sans doublon (relances CI, plusieurs tests).
 */
import { PrismaClient } from "@prisma/client";
import { seedRecetteCards } from "../e2e/support/cartes-catalogue.mjs";

const url = process.env.DATABASE_URL ?? "";
const host = (() => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
})();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
  console.error(`[seed-recette] Refus : DATABASE_URL n'est pas locale (hôte « ${host || "vide"} »).`);
  process.exit(1);
}

const db = new PrismaClient({ datasourceUrl: url });

const COMMUNITY = "recette-community";
const OTHER_COMMUNITY = "recette-other";
const USERS = {
  admin: { discordId: "e2e-zeyfro", discordName: "ZeyFro" },
  member: { discordId: "e2e-melah", discordName: "Melah" },
  pote: { discordId: "e2e-pote", discordName: "Pote Recette" },
  outsider: { discordId: "e2e-outsider", discordName: "Hors Serveur" },
};

async function main() {
  const community = await db.community.upsert({
    where: { slug: "recette" },
    create: {
      id: COMMUNITY,
      slug: "recette",
      name: "Serveur Recette",
      status: "ACTIVE",
      fairPlayCharter: "Charte de recette : respect, fair-play, aucune insulte.",
      // Les parcours « équipes » de la recette exigent la fonction activée.
      communityTeamsEnabled: true,
    },
    update: { status: "ACTIVE", communityTeamsEnabled: true },
  });
  const other = await db.community.upsert({
    where: { slug: "recette-other" },
    create: { id: OTHER_COMMUNITY, slug: "recette-other", name: "Serveur Voisin", status: "ACTIVE" },
    update: { status: "ACTIVE" },
  });

  const users = {};
  for (const [key, data] of Object.entries(USERS)) {
    const active = key === "outsider" ? other.id : community.id;
    users[key] = await db.user.upsert({
      where: { discordId: data.discordId },
      // Steam factice + onboarding terminé : le panneau d'accueil ne doit pas
      // recouvrir les parcours testés (aucun compte Steam réel n'est lié).
      create: {
        ...data,
        activeCommunityId: active,
        steamId64: `7656119000000${String(Object.keys(USERS).indexOf(key)).padStart(4, "0")}`,
        onboardingCompleted: true,
      },
      update: {
        discordName: data.discordName,
        activeCommunityId: active,
        steamId64: `7656119000000${String(Object.keys(USERS).indexOf(key)).padStart(4, "0")}`,
        onboardingCompleted: true,
      },
      select: { id: true, discordId: true },
    });
    const availability = await db.weeklyAvailability.count({ where: { userId: users[key].id } });
    if (availability === 0) {
      await db.weeklyAvailability.create({
        data: { userId: users[key].id, dayOfWeek: 3, startTime: "20:00", endTime: "23:00" },
      });
    }
  }

  const memberships = [
    { userId: users.admin.id, communityId: community.id, role: "ADMIN" },
    { userId: users.member.id, communityId: community.id, role: "MEMBER" },
    { userId: users.pote.id, communityId: community.id, role: "MEMBER" },
    { userId: users.outsider.id, communityId: other.id, role: "MEMBER" },
  ];
  for (const m of memberships) {
    await db.membership.upsert({
      where: { communityId_userId: { communityId: m.communityId, userId: m.userId } },
      create: { ...m, status: "ACTIVE" },
      update: { status: "ACTIVE", role: m.role },
    });
  }

  const games = {};
  const catalogue = [
    ["drg", "Deep Rock Galactic"],
    ["bg3", "Baldur's Gate 3"],
    ["deadlock", "Deadlock"],
  ];
  for (const [slug, name] of catalogue) {
    games[slug] = await db.game.upsert({
      where: { id: `recette-game-${slug}` },
      create: { id: `recette-game-${slug}`, name, source: "MANUAL", addedById: users.admin.id },
      update: { name },
      select: { id: true },
    });
  }

  const sessionDate = new Date(Date.now() + 7 * 24 * 3600_000);
  const session = await db.session.upsert({
    where: { id: "recette-session-vote" },
    create: {
      id: "recette-session-vote",
      name: "[RECETTE] Soirée à voter",
      date: sessionDate,
      votingDeadline: new Date(sessionDate.getTime() - 6 * 3600_000),
      status: "VOTING",
      visibility: "PUBLIC",
      createdById: users.admin.id,
      communityId: community.id,
      announceViaBot: false,
    },
    update: { status: "VOTING", date: sessionDate, votingDeadline: new Date(sessionDate.getTime() - 6 * 3600_000) },
  });
  const proposal = await db.proposal.upsert({
    where: { sessionId_gameId: { sessionId: session.id, gameId: games.drg.id } },
    create: { sessionId: session.id, gameId: games.drg.id, proposedById: users.member.id },
    update: {},
  });
  await db.vote.upsert({
    where: { proposalId_userId: { proposalId: proposal.id, userId: users.pote.id } },
    create: { proposalId: proposal.id, userId: users.pote.id },
    update: {},
  });

  await db.communityTeam.upsert({
    where: { id: "recette-team-recrute" },
    create: {
      id: "recette-team-recrute",
      communityId: community.id,
      gameId: games.deadlock.id,
      createdById: users.member.id,
      captainId: users.member.id,
      name: "Les Recrues de Recette",
      description: "Équipe de test, aucune donnée réelle.",
      platform: "PC",
      maxMembers: 4,
      isRecruiting: true,
    },
    update: { isRecruiting: true, communityId: community.id, gameId: games.deadlock.id },
  });
  // Le capitaine doit aussi être membre : sinon le premier joueur qui rejoint
  // devient « dernier membre » et ne peut plus partir sans dissoudre l'équipe.
  await db.communityTeamMember.upsert({
    where: { teamId_userId: { teamId: "recette-team-recrute", userId: users.member.id } },
    create: {
      communityId: community.id,
      teamId: "recette-team-recrute",
      userId: users.member.id,
    },
    update: {},
  });

  await seedRecetteCards(db);

  console.log(
    `[seed-recette] OK — communauté ${community.id}, ${Object.keys(users).length} utilisateurs de test, 3 jeux, 1 soirée en vote, 1 équipe qui recrute, 3 cartes.`
  );
}

main()
  .catch((error) => {
    console.error("[seed-recette] Échec :", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
