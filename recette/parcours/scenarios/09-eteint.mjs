// Interrupteur éteint = rien de visible, rien d'écrit, rien d'envoyé. Tout allumé, ce fichier garde les vraies requêtes des boutons
// (recette/.etat/requetes.json) ; une fois l'appli relancée en « rien » ou « prod », il les envoie aux fonctions éteintes.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { allume, attendre, BASE, db, egal, finJournal, jeton, jusqua, journalFaux, preparer, reglages, texte, verifier } from "../commun.mjs";
import { PAGES } from "../pages.mjs";

const fenetre = (page, nom) => page.getByRole("dialog").getByRole("button", { name: nom }).last().click();
const outil = (nom) => async (p) => { await p.getByRole("button", { name: new RegExp(`^${nom}`) }).first().click(); };
/** Un bouton par fonction : [nom, interrupteurs, compte, adresse, geste]. */
const GESTES = [
  ["accepter un échange de cartes", ["TCG_ENABLED", "CARD_TRADES_ENABLED", "POTES_FRIENDS_ENABLED"], "zephyr", "/cartes/echanges", async (p) => { await p.getByRole("button", { name: "Accepter", exact: true }).first().click(); await fenetre(p, "Échanger"); }],
  ["ouvrir un booster", ["TCG_ENABLED"], "zephyr", "/cartes", (p) => p.getByRole("button", { name: /^Ouvrir un booster/ }).first().click()],
  ["acheter un booster", ["TCG_ENABLED"], "cobalt", "/cartes", async (p) => { await p.getByRole("button", { name: /^Acheter/ }).first().click(); const c = p.getByRole("dialog").getByRole("button", { name: /Acheter|Confirmer/ }); if (await c.waitFor({ timeout: 3000 }).then(() => true, () => false)) await c.last().click(); }],
  ["recycler une carte", ["TCG_ENABLED", "TCG_USAGES_ENABLED"], "zephyr", "/cartes/atelier", async (p) => { await outil("Recycler")(p); await p.getByRole("button", { name: /Creeper n° 1 / }).first().click(); await fenetre(p, /^Recycler/); }],
  ["fabriquer une carte", ["TCG_ENABLED", "TCG_USAGES_ENABLED"], "zephyr", "/cartes/atelier", async (p) => { await outil("Fabriquer")(p); await p.getByRole("button", { name: /Fabriquer une carte Commune/ }).first().click(); await fenetre(p, /^Fabriquer pour/); }],
  ["récupérer un palier du pass", ["SEASON_PASS_ENABLED"], "zephyr", "/pass", (p) => p.getByRole("button", { name: /^Récupérer le palier 1 / }).click()],
  ["acheter à la boutique de la semaine", ["PROFILE_CUSTOMIZATION_ENABLED", "SHOP_ROTATION_ENABLED"], "zephyr", "/profil/boutique", async (p) => {
    const t = p.locator(".v6-tile"), b = p.locator("#essayage").getByRole("button", { name: /^Acheter/ });
    for (let i = 0; i < await t.count(); i++) { await t.nth(i).click(); await attendre(120); if (await b.count() && await b.first().isEnabled()) break; }
    await b.first().click(); await fenetre(p, "Confirmer");
  }],
  ["répondre au quiz", ["MINI_GAMES_ENABLED"], "zephyr", "/mini-jeux/quiz", (p) => p.locator("section[aria-labelledby=quiz-question] li button").first().click()],
  ["lancer un duel", ["MINI_GAMES_ENABLED", "TCG_ENABLED", "POTES_FRIENDS_ENABLED"], "zephyr", "/mini-jeux/duel", async (p) => { await p.getByLabel("Ton adversaire").selectOption({ label: "Mélodie" }); await p.getByRole("button", { name: "Lancer le duel" }).click(); }],
  ["proposer une idée", ["IDEA_BOX_ENABLED"], "slime", "/idees", async (p) => { await p.getByRole("button", { name: "Proposer une idée" }).click(); const d = p.getByRole("dialog"); await d.locator("input").first().fill("Idée envoyée à une page éteinte"); await d.locator("textarea").first().fill("Elle ne doit jamais être enregistrée."); await d.locator("button[type=submit]").click(); }],
  ["accepter une demande d'ami", ["POTES_FRIENDS_ENABLED"], "zephyr", "/potes", (p) => p.getByRole("button", { name: "Accepter", exact: true }).first().click()],
  ["masquer son profil", ["PROFILE_VISIBILITY_ENABLED"], "nox", "/potes", (p) => p.getByRole("button", { name: "Masquer mon profil" }).click()],
  ["écrire son statut du moment", ["PROFILE_HIGHLIGHTS_ENABLED"], "zephyr", "/profil", async (p) => { const c = p.getByLabel(/Ton statut/); await c.fill("Statut éteint"); await p.locator("form").filter({ has: c }).getByRole("button", { name: "Enregistrer" }).click(); }],
  ["rejoindre une soirée publique", ["SESSION_VISIBILITY_ENABLED"], "nox", "/sessions", (p) => p.getByRole("button", { name: "Rejoindre" }).first().click()],
  ["tirer un défi de la Tour", ["TOWER_CHALLENGES_ENABLED"], "cobalt", "/tower", (p) => p.getByRole("button", { name: "Tirer mon défi" }).click()],
  ["créer un tournoi de familles", ["TOURNAMENT_TEAMS_ENABLED"], "zephyr", "/tournois/equipes", async (p) => { await p.locator("#tt-name").fill("Tournoi éteint"); await p.locator("#tt-game").selectOption({ label: "Valheim" }); await p.getByRole("button", { name: "Créer", exact: true }).click(); }],
  ["supprimer son compte", ["ACCOUNT_DELETION_ENABLED"], "kenan", "/profil/compte", async (p) => { const m = /[«"]\s*([^»"]+?)\s*[»"]/.exec(await texte(p, "form:has(input[name=confirmation])"))?.[1] ?? "SUPPRIMER"; await p.locator("input[name=confirmation]").fill(m); await p.getByRole("button", { name: "Supprimer définitivement mon compte" }).click(); }],
];

const FICHIER = fileURLToPath(new URL("../../.etat/requetes.json", import.meta.url));
const eteinte = ([, besoin]) => !allume(...besoin);
const absente = async (p, reponse) => reponse?.status() === 404 || await p.getByText(/a rage quit/).first().waitFor({ timeout: 4000 }).then(() => true, () => false);
/** Tables techniques : compteurs de débit, verrous, journal d'erreurs. */
const TECHNIQUES = new Set(["RateLimitWindow", "CronLock", "ServerErrorLog", "_prisma_migrations"]);
/** Empreinte de chaque table : la moindre ligne ajoutée, changée ou retirée se voit. */
async function empreintes() {
  const tables = (await db.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`).map((t) => t.tablename).filter((t) => !TECHNIQUES.has(t));
  const sql = tables.map((t) => `SELECT '${t}' AS t, count(*)::text || ' ' || coalesce(md5(string_agg(md5(x::text), '' ORDER BY md5(x::text))), '') AS e FROM "${t}" x`).join(" UNION ALL ");
  return new Map((await db.$queryRawUnsafe(sql)).map((l) => [l.t, l.e]));
}
const changees = (avant, apres) => [...apres].filter(([t, e]) => avant.get(t) !== e).map(([t, e]) => `${t} (${avant.get(t)?.split(" ")[0]} → ${e.split(" ")[0]} lignes)`);
const envois = async (depuis) => (await journalFaux(depuis)).filter((l) => l.n > depuis && /discord|telegram|push/.test(l.hote) && l.methode !== "GET" && !/oauth2/.test(l.chemin)).map((l) => `${l.methode} ${l.chemin}`);

export default [
  { nom: "garder les requêtes des boutons", si: () => reglages !== null && GESTES.every((g) => !eteinte(g)), async jouer(a) {
    const { semer } = await import("../commun.mjs"), gardees = {};
    for (const [nom, , cle, adresse, geste] of GESTES) await a.etape(nom, async () => {
      a.tolerer(/ERR_FAILED|Failed to fetch|NetworkError|Failed to load resource/i);
      const { url, corps, entetes } = await preparer(a, cle, adresse, geste);
      await attendre(400); // le navigateur se plaint de la requête retenue pendant cette étape, pas la suivante
      gardees[nom] = { cle, chemin: url.replace(BASE, ""), corps: corps.toString("base64"), entetes: Object.fromEntries(Object.entries(entetes).filter(([n]) => n !== "cookie")) };
    });
    semer();
    mkdirSync(new URL(".", new URL("../../.etat/x", import.meta.url)), { recursive: true });
    writeFileSync(FICHIER, JSON.stringify(gardees));
  } },
  { nom: "pages éteintes", si: () => PAGES.some(eteinte), async jouer(a) {
    const fermees = PAGES.filter(eteinte);
    let avant, depart;
    await a.etape("chaque page répond 404, pour un membre comme pour un visiteur", async () => {
      a.tolerer(/404/);
      await a.aller("zephyr", "/"); await a.aller("admin", "/"); await attendre(1500);
      avant = await empreintes(); depart = await finJournal();
      const ouvertes = [];
      for (const [adresse, , cle = "zephyr"] of fermees) for (const qui of [cle, null]) {
        const p = await a.page(qui), r = await p.goto(BASE + adresse);
        const accueil = () => qui === null && new URL(p.url()).pathname === "/"; // le visiteur peut être renvoyé après coup
        if (!accueil() && !await absente(p, r) && !accueil()) ouvertes.push(`${adresse} (${qui ?? "visiteur"}, ${r?.status()}, arrivée ${new URL(p.url()).pathname})`);
      }
      egal(ouvertes, [], "pages éteintes qui répondent");
      return `${fermees.length} pages : ${fermees.map(([x]) => x).join(" ")}`;
    });
    await a.etape("les ouvrir n'écrit rien et n'envoie rien", async () => {
      await attendre(1500);
      egal(changees(avant, await empreintes()), [], "tables modifiées");
      egal(await envois(depart), [], "envois");
    });
    await a.etape("aucun lien n'y mène", async () => {
      const chemins = new Set(fermees.map(([x]) => x)), trouves = new Set();
      for (const cle of ["zephyr", "admin"]) for (const adresse of ["/", "/sessions", "/potes", "/profil", "/profil/parametres", "/profil/jeux", "/tower", "/tournois", "/equipes", "/bibliotheque", "/guide", "/bien-demarrer", "/profil/boutique", "/classement", ...(cle === "admin" ? ["/admin"] : [])]) {
        const p = await a.aller(cle, adresse, { statut: null });
        const plus = p.getByRole("button", { name: /^Plus/ }).first();
        if (await plus.count() && await plus.isVisible()) { await plus.click().catch(() => {}); await attendre(200); }
        for (const h of await p.locator("a[href]").evaluateAll((l) => l.map((e) => new URL(e.href, location.href)).filter((u) => u.origin === location.origin).map((u) => u.pathname))) if (chemins.has(h)) trouves.add(`${h} depuis ${adresse}`);
      }
      a.tolerer(/404/);
      egal([...trouves], [], "liens vers une page éteinte");
    });
  } },
  { nom: "requêtes directes vers une fonction éteinte", si: () => GESTES.some(eteinte), async jouer(a) {
    const gardees = existsSync(FICHIER) ? JSON.parse(readFileSync(FICHIER, "utf8")) : {};
    for (const [nom, besoin] of GESTES.filter(eteinte)) await a.etape(`${nom} (${besoin.filter((b) => !allume(b)).join(", ")} éteint)`, async () => {
      const r = gardees[nom];
      verifier(r, "requête absente : lance d'abord ce fichier avec « recette/lancer.sh tout » (filtre « garder »)");
      await a.aller(r.cle, "/"); await attendre(600); // la première visite du jour compte pour la série du joueur
      const avant = await empreintes(), depart = await finJournal();
      const reponse = await fetch(BASE + r.chemin, { method: "POST", redirect: "manual", body: Buffer.from(r.corps, "base64"), headers: { ...r.entetes, cookie: `authjs.session-token=${await jeton(r.cle)}` } });
      await reponse.arrayBuffer(); await attendre(900);
      verifier(!reponse.headers.get("x-nextjs-action-not-found"), "l'action n'existe plus dans cette image : relance la capture");
      egal(changees(avant, await empreintes()), [], `écritures (réponse ${reponse.status})`);
      egal(await envois(depart), [], "envois");
      verifier(reponse.status < 500, `réponse ${reponse.status} : le refus doit être propre`);
      return `réponse ${reponse.status}`;
    });
  } },
  { nom: "tâches planifiées sans interrupteur d'envoi", si: () => !allume("NOTIFICATION_EXECUTOR_ENABLED"), async jouer(a) {
    const { lancer } = await import("../outils-temps.mjs");
    await a.etape("aucune tâche n'envoie de message ni ne tombe en erreur", async () => {
      const depart = await finJournal(), noms = lancer("tache.sh").split("\n").filter((n) => n && !n.startsWith("backfill/")), refus = [];
      for (const n of noms) try { lancer("tache.sh", n); } catch (e) { refus.push(`${n} : ${String(e.stdout ?? e.message).replace(/\s+/g, " ").slice(0, 120)}`); }
      await jusqua(async () => true, "fin des travaux différés"); await attendre(5000);
      // L'ancien salon (webhook de trophées, de niveau et de résultat) n'a pas d'interrupteur : il est dans main depuis toujours. Rien d'autre ne doit partir.
      const partis = (await journalFaux(depart, "discord.com")).filter((l) => l.n > depart && l.methode !== "GET"), ancien = partis.filter((l) => /\/webhooks\//.test(l.chemin) && /Trophée débloqué|Nouveau rang|passe niveau/.test(JSON.stringify(l.corps)));
      egal(partis.filter((l) => !ancien.includes(l)).map((l) => `${l.methode} ${l.chemin} ${JSON.stringify(l.corps).slice(0, 160)}`), [], "envois");
      const graves = refus.filter((r) => /→ 5\d\d/.test(r) && !/→ 503/.test(r));
      egal(graves, [], "tâches en erreur");
      return `${noms.length} tâches, ${ancien.length} message(s) de l'ancien webhook${refus.length ? `, refusées car éteintes : ${refus.map((r) => r.split(" ")[0]).join(", ")}` : ""}`;
    });
  } },
];
