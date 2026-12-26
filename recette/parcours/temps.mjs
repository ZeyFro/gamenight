// Le temps qui passe : node recette/parcours/temps.mjs [--continuer]
// Avance l'heure simulée (recette/temps.sh), lance les tâches planifiées (recette/tache.sh), contrôle la base et le journal du faux Discord.
// Repart d'une base semée à l'heure réelle et remet l'heure réelle à la fin.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cleSemaine } from "../donnees/base.mjs";
import { Arret, Atelier, db, ecarts, egal, horloge, id, jusqua, lancerNavigateur, semer, serveur, texte, verifier } from "./commun.mjs";

const script = (nom) => fileURLToPath(new URL(`../${nom}`, import.meta.url));
if (!existsSync(script("temps.sh"))) { console.log("Ignoré : recette/temps.sh absent (l'environnement Docker est nécessaire)."); await db.$disconnect(); process.exit(0); }
const lancer = (nom, ...args) => execFileSync("bash", [script(nom), ...args], { encoding: "utf8" }).trim();
const tache = (nom) => lancer("tache.sh", nom);
const FAUX = process.env.FAUX_URL || "http://127.0.0.1:3490";
const journal = async (motif, depuis = 0) => (await (await fetch(`${FAUX}/__journal?hote=discord.com&depuis=${depuis}`)).json()).filter((l) => l.n > depuis && ["POST", "PATCH"].includes(l.methode) && motif.test(JSON.stringify(l.corps ?? "")));
const dernier = async () => Math.max(0, ...(await (await fetch(`${FAUX}/__journal`)).json()).map((l) => l.n));

/** « AAAA-MM-JJ HH:MM » à Paris pour un jour civil décalé. */
const paris = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(ms);
const jour = (n) => paris(Date.UTC(...aujourdhui.map((v, i) => v + (i === 1 ? -1 : i === 2 ? n : 0)), 12)).slice(0, 10);
const aujourdhui = paris(Date.now()).slice(0, 10).split("-").map(Number);
const [annee, mois] = aujourdhui;
const premier = (n) => new Date(Date.UTC(annee, mois - 1 + n, 1)).toISOString().slice(0, 10);
const versLundi = ((8 - new Date(Date.UTC(annee, mois - 1, aujourdhui[2])).getUTCDay()) % 7) || 7;
const finTour = [[annee, 4], [annee, 7], [annee, 9], [annee, 12], [annee + 1, 4]].map(([a, m]) => `${a}-${String(m).padStart(2, "0")}-01`).find((d) => d > premier(1));

async function regler(quand) {
  if (quand.endsWith("maintenant")) return;
  lancer("temps.sh", quand);
  const [{ t }] = await db.$queryRaw`SELECT now() AS t`;
  horloge.avance = t.getTime() - Date.now();
  egal(paris(t).slice(0, 13), quand.slice(0, 13), "heure de la base");
}
const missions = (cle, periodKey) => db.missionAssignment.findMany({ where: { userId: id(cle), periodKey } });

let soiree;
const etapes = [
  { quand: `${jour(0)} maintenant`, nom: "créer une soirée demain à 21 h : annonce et fil sur le faux Discord", async faire(a) {
    const n = await dernier(), p = await a.aller("zephyr", "/sessions"), f = p.locator("form:has(input[name=notifyUserId])").first();
    await f.locator("input[name=date]").first().fill(jour(1));
    await f.locator("input[name=time]").first().fill("21:00");
    for (const nom of ["Mélodie", "Slime"]) await f.locator("label").filter({ hasText: nom }).locator("input[name=notifyUserId]").first().check({ force: true });
    const avant = new Set((await db.session.findMany({ select: { id: true } })).map((s) => s.id));
    await f.getByRole("button", { name: "Créer la soirée" }).click();
    soiree = await jusqua(async () => (await db.session.findMany()).find((s) => !avant.has(s.id)), "soirée créée");
    verifier(soiree.announceViaBot, "la soirée n'est pas annoncée par le bot");
    tache("notification-executor");
    const l = await jusqua(async () => { const x = await journal(/./, n); return x.length >= 2 && x; }, "annonce au journal Discord", 20_000);
    return `${l.length} appels Discord`;
  } },
  { quand: `${jour(1)} 00:03`, nom: "minuit : nouvelles missions et nouveau quiz", async faire(a) {
    await a.aller("zephyr", "/missions");
    const m = await jusqua(async () => { const l = await missions("zephyr", jour(1)); return l.length && l; }, "missions du nouveau jour");
    verifier(m.every((l) => l.progress === 0 && l.status === "ACTIVE"), "missions du jour déjà avancées");
    const p = await a.aller("zephyr", "/mini-jeux/quiz");
    verifier(await p.locator("section[aria-labelledby=quiz-question] li button").count() > 0, "pas de quiz pour le nouveau jour");
    return `${m.length} missions`;
  } },
  { quand: `${jour(1)} 19:10`, nom: "rappel deux heures avant la soirée, une seule fois", async faire() {
    const n = await dernier();
    tache("reminders"); tache("notification-executor");
    const recus = await jusqua(async () => { const l = await journal(/Rappel|⏰/, n); return l.length && l; }, "rappel au journal Discord", 20_000);
    await new Promise((ok) => setTimeout(ok, 2500));
    const premierTour = (await journal(/Rappel|⏰/, n)).length, m = await dernier();
    tache("reminders"); tache("notification-executor");
    await new Promise((ok) => setTimeout(ok, 2500));
    egal((await journal(/Rappel|⏰/, m)).length, 0, "rappels envoyés une seconde fois");
    return `${Math.max(premierTour, recus.length)} message(s)`;
  } },
  { quand: `${jour(versLundi)} 00:05`, nom: "lundi : la boutique change", async faire(a) {
    const semaine = cleSemaine(jour(versLundi)), avant = await db.shopOffer.findMany({ where: { weekKey: { not: semaine } }, orderBy: { weekKey: "desc" } });
    await a.aller("zephyr", "/profil/boutique");
    const offres = await jusqua(async () => { const l = await db.shopOffer.findMany({ where: { weekKey: semaine } }); return l.length && l; }, `offres de la semaine ${semaine}`);
    const passees = new Set(avant.filter((o) => o.weekKey === avant[0]?.weekKey).map((o) => o.itemId));
    verifier(!passees.size || offres.some((o) => !passees.has(o.itemId)), "mêmes offres que la semaine passée");
    return `${offres.length} offres (${semaine})`;
  } },
  { quand: `${jour(4)} 12:00`, nom: "la preuve de la Tour est tranchée à la fin du vote", async faire() {
    tache("notification-executor");
    const t = await jusqua(async () => { const x = await db.towerChallengeAttempt.findUnique({ where: { id: "r-essai-vote" } }); return x.status !== "SUBMITTED" && x; }, "vote clos", 20_000);
    const p = await db.towerChallengeProgress.findFirst({ where: { userId: id("yuichiro") } });
    if (t.status === "APPROVED") verifier(Number(p?.floorsClimbed ?? 0) >= t.rewardFloors, "étages non crédités");
    return `${t.status}, ${p?.floorsClimbed ?? 0} étage(s)`;
  } },
  { quand: `${premier(1)} 00:20`, nom: "la guerre du mois attend une heure avant sa clôture", async faire() {
    tache("faction-war");
    egal(await db.factionWar.count({ where: { closedAt: { not: null } } }), 0, "guerres closes trop tôt");
  } },
  { quand: `${premier(1)} 01:10`, nom: "la guerre du mois se clôt, la suivante s'ouvre, une seule fois", async faire(a) {
    const n = await dernier();
    tache("faction-war");
    const close = await jusqua(() => db.factionWar.findFirst({ where: { closedAt: { not: null } } }), "guerre close");
    egal(await db.factionWar.count({ where: { closedAt: null, communityId: await serveur() } }), 1, "guerres ouvertes pour le nouveau mois");
    const primes = await db.factionWarReward.count(), xp = await db.xpEvent.count(), boosters = await db.boosterLedger.count();
    tache("faction-war");
    egal([await db.factionWarReward.count(), await db.xpEvent.count(), await db.boosterLedger.count()], [primes, xp, boosters], "récompenses versées deux fois");
    tache("notification-executor");
    await a.aller("zephyr", "/factions");
    return `${primes} récompenses, classement ${JSON.stringify(close.standings).length} caractères, ${(await journal(/./, n)).length} message(s) Discord`;
  } },
  { quand: `${premier(1)} 01:20`, nom: "fin de la saison mensuelle : progression à zéro, solde gardé", async faire() {
    const C = await serveur(), avant = await db.communityMemberStats.findMany({ where: { communityId: C }, orderBy: { userId: "asc" } }), n = await dernier();
    const ancienne = await db.season.findFirst({ where: { communityId: C, isActive: true } });
    tache("monthly-tasks");
    await jusqua(async () => !(await db.season.findUnique({ where: { id: ancienne.id } })).isActive, "saison close", 20_000);
    const apres = await db.communityMemberStats.findMany({ where: { communityId: C }, orderBy: { userId: "asc" } });
    egal(apres.map((s) => s.xpBalance), avant.map((s) => s.xpBalance), "soldes de la boutique");
    egal(apres.filter((s) => s.xpTotal !== 0).length, 0, "joueurs dont la progression n'est pas à zéro");
    egal(await db.seasonSnapshot.count({ where: { seasonId: ancienne.id } }), avant.length, "joueurs au classement final");
    const messages = await jusqua(async () => { const l = await journal(/terminée/, n); return l.length && l; }, "annonce Discord de fin de saison");
    tache("monthly-tasks");
    egal(await db.season.count({ where: { communityId: C, isActive: true } }), 1, "saisons actives");
    return `${messages.length} annonce(s)`;
  } },
  { quand: `${annee + 1}-01-02 10:00`, nom: "le bilan de l'année écoulée est complet", async faire(a) {
    const t = await texte(await a.aller("zephyr", `/bilan/${annee}`));
    verifier(t.includes(String(annee)), `année ${annee} absente du bilan`);
    const p = await a.aller("zephyr", "/bilan");
    verifier(!/introuvable|rage quit/.test(await texte(p, "body")), "le bilan proposé est introuvable");
  } },
  { quand: `${finTour} 01:10`, nom: "fin de la saison de la Tour : le pass repart, les paliers gagnés sont versés", async faire(a) {
    tache("notification-executor");
    const n = await jusqua(async () => { const k = await db.seasonPassClaim.count({ where: { userId: id("zephyr") } }); return k >= 20 && k; }, "paliers de l'ancienne saison versés", 20_000);
    const p = await a.aller("zephyr", "/pass");
    egal(await p.getByRole("button", { name: /^Récupérer/ }).count(), 0, "récompenses proposées dans la nouvelle saison");
    tache("notification-executor");
    egal(await db.seasonPassClaim.count({ where: { userId: id("zephyr") } }), n, "paliers après un second passage");
    return `${n} paliers versés`;
  } },
].sort((x, y) => x.quand.localeCompare(y.quand));

const navigateur = await lancerNavigateur();
let ko = [];
try {
  lancer("temps.sh", "reel");
  semer();
  for (const { quand, nom, faire } of etapes) {
    // Une page neuve à chaque saut : la session est forgée à l'heure simulée.
    const a = new Atelier(navigateur, { continuer: process.argv.includes("--continuer") });
    a.scenario = `temps ${quand}`;
    try { await a.etape(nom, async () => { await regler(quand); const r = await faire(a); egal(await ecarts(), [], "invariants"); return r; }); } finally { ko.push(...a.bilan.ko); await a.fermer(); }
  }
} catch (erreur) { if (!(erreur instanceof Arret)) throw erreur; } finally { lancer("temps.sh", "reel"); await navigateur.close(); await db.$disconnect(); }
console.log(ko.length ? `Bilan : ${ko.length} KO.` : `Bilan : ${etapes.length} étapes OK.`);
process.exitCode = ko.length ? 1 : 0;
