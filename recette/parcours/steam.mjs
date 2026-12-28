// XP en jouant sur Steam (cahier E05, R01, R02, R05, R06) : node recette/parcours/steam.mjs [--continuer]
// Le faux Steam dit à quoi joue Slime, l'heure simulée avance d'un quart d'heure et la vraie tâche `steam-library-sync` passe à chaque fois.
import { Arret, Atelier, allume, attendre, db, ecarts, egal, FAUX, id, lancerNavigateur, redemarrer, semer, solde, texte, verifier } from "./commun.mjs";
import { dernier, jour, lancer, regler, tache } from "./outils-temps.mjs";

if (!allume("STEAM_PLAY_XP_ENABLED")) { console.log("Ignoré : STEAM_PLAY_XP_ENABLED est éteint (recette/lancer.sh tout)."); await db.$disconnect(); process.exit(0); }
const COMPTE = "76561190000000004", AMI = "76561190000000003";
const JEUX = { valheim: { appid: 892970, name: "Valheim" }, terraria: { appid: 105600, name: "Terraria" } };
const minutes = { valheim: 6000, terraria: 6000 };
/** Slime joue à ce jeu (`null` : plus rien) ; son temps total suit, comme sur Steam. */
async function jouerA(jeu, compte = COMPTE) {
  const jeux = Object.entries(JEUX).map(([cle, j]) => ({ ...j, playtime_forever: minutes[cle], playtime_2weeks: 600 }));
  const r = await fetch(`${FAUX}/__etat`, { method: "PUT", body: JSON.stringify({ services: { steam: { [compte]: { jeux, enJeu: jeu ? JEUX[jeu] : null } } } }) });
  verifier(r.ok, `faux Steam : ${r.status}`);
}
const lectures = async (depuis) => (await (await fetch(`${FAUX}/__journal?hote=api.steampowered.com&depuis=${depuis}`)).json()).filter((l) => JSON.stringify(l).includes(COMPTE)).length;
const heure = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const gains = (jourCivil) => db.xpEvent.findMany({ where: { userId: id("slime"), reason: "STEAM_PLAY", sourceId: { startsWith: `${jourCivil}:h` } }, orderBy: { sourceId: "asc" } }).then((l) => l.map((e) => e.amount));
/** Joue de `debut` à `fin` (minutes du jour), un passage de la tâche tous les quarts d'heure. */
async function partie(jourCivil, jeu, debut, fin, ami = null) {
  for (let m = debut; m <= fin; m += 15) {
    if (m > debut) minutes[jeu] += 15;
    await jouerA(jeu);
    if (ami) await jouerA(jeu, ami);
    await regler(`${jourCivil} ${heure(m)}`);
    tache("steam-library-sync");
  }
}
/** Ferme le jeu ; les heures en attente se paient aux passages suivants. */
async function fermer(jourCivil, debut) {
  await jouerA(null);
  for (let m = debut; m <= debut + 75; m += 15) { await regler(`${jourCivil} ${heure(m)}`); tache("steam-library-sync"); }
}
const bouton = async (a, nom) => { const p = await a.aller("slime", "/profil/jeux"); return p.getByRole("button", { name: nom, exact: true }); };
const partage = async () => (await db.user.findUniqueOrThrow({ where: { id: id("slime") } })).steamPlayXpEnabled;

const etapes = [
  { nom: "R06 un nouveau compte ne partage rien", async faire(a) {
    egal((await db.user.findUniqueOrThrow({ where: { id: id("neuf") } })).steamPlayXpEnabled, false, "partage d'un nouveau compte");
    // Tout le monde a refusé : la tâche ne doit rallumer personne.
    await db.user.updateMany({ data: { steamPlayXpEnabled: false, steamShareRefusedAt: new Date() } });
    verifier(await (await bouton(a, "Partager mon activité Steam")).isVisible(), "bouton absent");
  } },
  { nom: "R06 partage refusé : la tâche ne lit rien de ce joueur", async faire() {
    await jouerA("valheim"); await regler(`${jour(1)} 09:00`);
    const n = await dernier(); tache("steam-library-sync"); await attendre(1000);
    egal(await lectures(n), 0, "lectures Steam du compte");
    egal(await db.steamPlayDay.count({ where: { userId: id("slime") } }), 0, "temps de jeu enregistré");
  } },
  { nom: "R06 allumer le partage : texte affiché, la tâche lit le compte", async faire(a) {
    await (await bouton(a, "Partager mon activité Steam")).click();
    await a.active.getByRole("button", { name: "Ne plus partager mon activité Steam" }).waitFor();
    verifier((await texte(a.active)).includes("Activé : ton activité Steam est partagée"), "texte « Activé » absent");
    const n = await dernier(); tache("steam-library-sync"); await attendre(1000);
    verifier(await lectures(n) > 0, "le compte n'est pas lu alors que le partage est allumé");
    await a.aller("melodie", `/potes/${id("slime")}`);
  } },
  { nom: "E05 plus de 6 h de jeu : 20, 20, 20, 10, 10, 10, puis rien", async faire(a) {
    const J = jour(1), avant = await solde("slime");
    await partie(J, "valheim", 9 * 60 + 15, 13 * 60 + 15);
    await partie(J, "terraria", 13 * 60 + 30, 17 * 60 + 30);
    await fermer(J, 17 * 60 + 45);
    egal(await gains(J), [20, 20, 20, 10, 10, 10], "XP par heure");
    egal(await solde("slime") - avant - (await autres(J)), 90, "solde gagné en jouant");
    const p = await a.aller("slime", "/profil/jeux");
    verifier(/3 suivantes à 50 %/.test(await texte(p)), "règle « les 3 suivantes à 50 % » absente");
    return "8 h de jeu, 90 XP";
  } },
  { nom: "R05 un jeu laissé ouvert 7 h : 4 h payées, 70 XP", async faire() {
    const J = jour(2);
    await partie(J, "valheim", 9 * 60, 16 * 60);
    await fermer(J, 16 * 60 + 15);
    egal(await gains(J), [20, 20, 20, 10], "XP par heure");
    return `${(await db.steamPlayDay.findFirst({ where: { userId: id("slime"), dayKey: J } })).minutes} minutes comptées`;
  } },
  { nom: "R06 activé d'office : Mélodie n'a rien fait, la tâche allume son partage ; les refus restent", async faire(a) {
    await regler(`${jour(3)} 08:00`);
    await db.user.update({ where: { id: id("melodie") }, data: { steamPlayXpEnabled: false, steamShareRefusedAt: null, steamSharePromptShownAt: null } });
    tache("steam-library-sync");
    egal((await db.user.findUniqueOrThrow({ where: { id: id("melodie") } })).steamPlayXpEnabled, true, "partage de Mélodie");
    egal((await db.user.findUniqueOrThrow({ where: { id: id("zephyr") } })).steamPlayXpEnabled, false, "partage de Zéphyr, qui a refusé");
    const p = await a.aller("melodie", "/profil"), fenetre = p.getByRole("dialog", { name: "Ton activité Steam est partagée" });
    await fenetre.waitFor();
    await fenetre.getByRole("button", { name: "D’accord" }).click();
    egal(await (async () => { await p.reload(); await attendre(3500); return fenetre.count(); })(), 0, "fenêtre montrée une seconde fois");
  } },
  { nom: "R01 et R02 Slime et Mélodie sur le même jeu 1 h 15 : l'heure payée, plus 10 XP chacun, une seule fois", async faire() {
    const J = jour(3), bonus = (cle) => db.xpEvent.findMany({ where: { userId: id(cle), reason: "STEAM_PLAY", sourceId: { startsWith: `party:${J}:` } } }).then((l) => l.map((e) => e.amount));
    await partie(J, "valheim", 9 * 60, 10 * 60 + 15, AMI);
    await jouerA(null, AMI);
    await fermer(J, 10 * 60 + 30);
    egal([await bonus("slime"), await bonus("melodie")], [[10], [10]], "bonus de partie");
    egal(await gains(J), [20], "XP de l'heure de Slime");
    egal(await db.xpEvent.count({ where: { userId: id("melodie"), reason: "STEAM_PLAY", sourceId: `${J}:h1` } }), 1, "heure payée à Mélodie");
    egal(await db.xpEvent.count({ where: { sourceId: { startsWith: `party:${J}:` }, userId: { notIn: [id("slime"), id("melodie")] } } }), 0, "bonus versés à d'autres");
    return "20 XP + 10 XP chacun";
  } },
  { nom: "R06 éteindre le partage : bouton revenu, plus de lecture ni d'XP", async faire(a) {
    const J = jour(4);
    await regler(`${J} 09:00`);
    await (await bouton(a, "Ne plus partager mon activité Steam")).click();
    await a.active.getByRole("button", { name: "Partager mon activité Steam", exact: true }).waitFor();
    egal(await partage(), false, "réglage en base");
    const n = await dernier();
    await partie(J, "valheim", 9 * 60 + 15, 11 * 60 + 30);
    egal(await lectures(n), 0, "lectures Steam du compte");
    egal(await gains(J), [], "XP après l'extinction");
  } },
];
/** XP reçue ce jour-là pour autre chose que les heures de jeu (missions, série). */
async function autres(J) {
  const l = await db.xpEvent.findMany({ where: { userId: id("slime"), createdAt: { gte: new Date(Date.parse(`${J}T00:00:00Z`)) } } });
  return l.filter((e) => !(e.reason === "STEAM_PLAY" && e.sourceId?.startsWith(`${J}:h`))).reduce((s, e) => s + e.amount, 0);
}

const navigateur = await lancerNavigateur();
const ko = [];
try {
  lancer("temps.sh", "reel"); redemarrer(); semer();
  for (const { nom, faire } of etapes) {
    const a = new Atelier(navigateur, { continuer: process.argv.includes("--continuer") });
    a.scenario = "steam";
    try { await a.etape(nom, async () => { const r = await faire(a); egal(await ecarts(), [], "invariants"); return r; }); } finally { ko.push(...a.bilan.ko); await a.fermer(); }
  }
} catch (erreur) { if (!(erreur instanceof Arret)) throw erreur; } finally { await jouerA(null).catch(() => {}); lancer("temps.sh", "reel"); await navigateur.close(); await db.$disconnect(); }
console.log(ko.length ? `Bilan : ${ko.length} KO.` : `Bilan : ${etapes.length} étapes OK.`);
process.exitCode = ko.length ? 1 : 0;
