#!/usr/bin/env node
// Nettoyage des objets de recette — INVENTAIRE EN LECTURE SEULE (simulation).
//
// Liste les objets portant le marqueur « [TEST] » (soirées, tournois, projets,
// défis Tower) et l'équipe « TEST RECETTE », avec leurs fils et vocaux Discord
// enregistrés. C'est le mode « simulation » : il n'écrit RIEN et ne supprime
// RIEN. La suppression est une procédure humaine documentée
// (docs/PROCEDURES_PREUVES.md § « Nettoyage des objets [TEST] »), qui utilise
// les chemins normaux de l'application puis les identifiants listés ici.
//
// Aucun objet sans marqueur explicite n'est jamais listé : une vraie soirée
// nommée « Soirée test » ne ressort pas.
//
// Usage :
//   DATABASE_URL=… node scripts/inventory-test-objects.mjs
//   DATABASE_URL=… node scripts/inventory-test-objects.mjs --community <id>
//   DATABASE_URL=… node scripts/inventory-test-objects.mjs --json
import { isTestObjectName, isTestTeamName, selectTestObjects } from "./inventory-test-objects-lib.mjs";

const args = process.argv.slice(2);
const json = args.includes("--json");
const communityIndex = args.indexOf("--community");
const communityId = communityIndex >= 0 ? args[communityIndex + 1] : null;

if (communityIndex >= 0 && !communityId) {
  console.error("--community attend un identifiant de communauté.");
  process.exit(2);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL est requis (lecture seule). Aucune écriture n'est faite par ce script.");
  process.exit(2);
}

async function main() {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient();
  const scope = communityId ? { communityId } : {};
  try {
    const [sessions, tournaments, projects, challenges, teams] = await Promise.all([
      db.session.findMany({
        where: { name: { contains: "[TEST]", mode: "insensitive" }, ...scope },
        select: { id: true, name: true, date: true, status: true, communityId: true,
          discordSpace: { select: { threadId: true, voiceChannelId: true, cleanedAt: true } } },
        orderBy: { date: "asc" },
      }),
      db.tournament.findMany({
        where: { name: { contains: "[TEST]", mode: "insensitive" }, ...(communityId ? { communityId } : {}) },
        select: { id: true, name: true, status: true, discordChannelId: true, communityId: true },
        orderBy: { createdAt: "asc" },
      }),
      db.project.findMany({
        where: { name: { contains: "[TEST]", mode: "insensitive" }, ...scope },
        select: { id: true, name: true, status: true, publicThreadId: true, privateThreadId: true, communityId: true },
        orderBy: { createdAt: "asc" },
      }),
      db.towerChallengeDefinition.findMany({
        where: { title: { contains: "[TEST]", mode: "insensitive" }, ...scope },
        select: { id: true, title: true, active: true, communityId: true },
        orderBy: { createdAt: "asc" },
      }),
      db.communityTeam.findMany({
        where: { name: { contains: "TEST RECETTE", mode: "insensitive" }, ...scope },
        select: { id: true, name: true, communityId: true,
          discordSpaces: { select: { channelId: true, voiceChannelId: true, archived: true, deletedAt: true } } },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const report = {
      simulation: true,
      generatedAt: new Date().toISOString(),
      communityId: communityId ?? "toutes",
      sessions: selectTestObjects(sessions, "session", (s) => isTestObjectName(s.name)),
      tournaments: selectTestObjects(tournaments, "tournament", (t) => isTestObjectName(t.name)),
      projects: selectTestObjects(projects, "project", (p) => isTestObjectName(p.name)),
      challenges: selectTestObjects(challenges, "tower-challenge", (c) => isTestObjectName(c.title)),
      // Le filtre SQL peut ramener « Les Testeurs » : la règle exacte tranche.
      teams: teams.filter((team) => isTestTeamName(team.name)),
    };

    if (json) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    const line = (row) => {
      const discord = [
        row.discordSpace?.threadId ? `fil ${row.discordSpace.threadId}` : null,
        row.discordSpace?.voiceChannelId ? `vocal ${row.discordSpace.voiceChannelId}` : null,
        row.discordChannelId ? `salon ${row.discordChannelId}` : null,
        row.publicThreadId ? `fil public ${row.publicThreadId}` : null,
        row.privateThreadId ? `fil privé ${row.privateThreadId}` : null,
      ].flatMap((x) => (x ? [x] : [])).join(" · ");
      return `  ${row.id} | ${row.name ?? row.title} | ${row.status ?? (row.active ? "actif" : "inactif")}${discord ? ` | ${discord}` : ""}`;
    };

    console.log("Nettoyage des objets [TEST] — SIMULATION (lecture seule, aucune suppression).");
    console.log(`Base interrogée : celle de DATABASE_URL. Communauté : ${report.communityId}.`);
    console.log("Suppression : docs/PROCEDURES_PREUVES.md § « Nettoyage des objets [TEST] ».\n");

    const sections = [
      ["Soirées", report.sessions],
      ["Tournois", report.tournaments],
      ["Projets", report.projects],
      ["Défis Tower", report.challenges],
    ];
    let total = 0;
    for (const [label, rows] of sections) {
      console.log(`${label} [TEST] : ${rows.length}`);
      for (const row of rows) console.log(line(row));
      total += rows.length;
    }
    console.log(`Équipes TEST RECETTE : ${report.teams.length}`);
    for (const team of report.teams) {
      const spaces = team.discordSpaces.map((space) =>
        `salon ${space.channelId}${space.voiceChannelId ? ` · vocal ${space.voiceChannelId}` : ""}${space.deletedAt ? " (supprimé)" : space.archived ? " (archivé)" : ""}`);
      console.log(`  ${team.id} | ${team.name}${spaces.length ? ` | ${spaces.join(" · ")}` : ""}`);
    }
    total += report.teams.length;
    console.log(`\nTotal candidats : ${total}. Aucune suppression effectuée — mode simulation.`);
  } finally {
    await db.$disconnect();
  }
}

await main();
