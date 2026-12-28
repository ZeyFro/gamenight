// Outils communs des parcours : navigateur, session forgée, étapes, contrôles de page.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { exiger, ouvrirBase } from "../donnees/base.mjs";
import { joueur } from "../donnees/joueurs.mjs";

export const BASE = (process.env.BASE_URL || "http://localhost:3400").replace(/\/$/, "");
if (!["127.0.0.1", "localhost", "appli"].includes(new URL(BASE).hostname)) throw new Error("Refus : BASE_URL doit être l'appli locale de la recette.");
export const CAPTURES = process.env.GN_CAPTURES || join(tmpdir(), "gn-recette-captures");
// Valeurs publiques de recette/compose.yaml quand rien n'est précisé.
process.env.DATABASE_URL ||= "postgresql://recette:recette@127.0.0.1:55600/gamenight_recette";
const SECRET = process.env.AUTH_SECRET || "recette-secret-de-session-sans-valeur";

export const db = ouvrirBase();
export const id = (cle) => joueur(cle).id;
export const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Vérifie une condition ; le message dit ce qui était attendu. */
export function verifier(condition, message) { if (!condition) throw new Error(message); }
export function egal(obtenu, attendu, quoi) {
  if (JSON.stringify(obtenu) !== JSON.stringify(attendu)) throw new Error(`${quoi} : attendu ${JSON.stringify(attendu)}, obtenu ${JSON.stringify(obtenu)}`);
}
/** Attend qu'une lecture en base (ou à l'écran) devienne vraie. */
export async function jusqua(lire, quoi, delai = 12_000) {
  const fin = Date.now() + delai;
  let valeur;
  do { valeur = await lire(); if (valeur) return valeur; await attendre(200); } while (Date.now() < fin);
  throw new Error(`${quoi} : toujours pas vrai après ${delai / 1000} s`);
}

/** Avance de l'heure simulée sur l'heure réelle, en ms (temps.mjs la règle). */
export const horloge = { avance: 0 };
export async function jeton(cle) {
  const maintenant = Date.now() + horloge.avance;
  const { discordId, nom } = joueur(cle);
  const { encode } = await import(exiger.resolve("next-auth/jwt"));
  return encode({ maxAge: 400 * 86_400, secret: SECRET, salt: "authjs.session-token", token: { sub: discordId, discordId, name: nom, sessionCreatedAt: maintenant, discordSyncedAt: maintenant } });
}

export async function lancerNavigateur() {
  const { chromium } = exiger("playwright");
  const dispo = "/opt/pw-browsers/chromium";
  // Les noms extérieurs mènent aux faux services ; `page` coupe malgré tout ces hôtes, sauf demande contraire.
  const args = ["--disable-background-networking", "--disable-component-update", "--no-proxy-server", `--host-resolver-rules=MAP * ${process.env.FAUX_TLS || "127.0.0.1:3491"}, EXCLUDE localhost, EXCLUDE 127.0.0.1`];
  return chromium.launch({ args, ...(existsSync(dispo) && { executablePath: dispo }) });
}

/** Bruits connus qui ne viennent pas de l'appli : préchargement interrompu, catalogue IGDB extérieur sans clé (502 prévu). */
const BRUIT = [/https:\/\/(discord|steamcommunity)\.com\/favicon/, /502.*\/api\/igdb\/search/, /ERR_ABORTED/, /net::ERR_NETWORK_CHANGED/, /was preloaded using link preload but not used/];
export class Atelier {
  /** @param {{largeur?: number, theme?: "sombre"|"clair", lent?: boolean, continuer?: boolean}} options */
  constructor(navigateur, options = {}) {
    Object.assign(this, { navigateur, largeur: 1440, theme: "sombre", lent: false, continuer: false, ...options });
    this.pages = new Map();
    this.incidents = [];
    this.attendus = [];
    this.besoins = {};
    this.bilan = { ok: 0, sans: 0, ko: [] };
    this.scenario = "";
  }

  /** Page connectée d'un joueur (`null` = visiteur), créée une fois par scénario. `fauxServices` : laisse sortir vers le faux Discord et le faux Steam. */
  async page(cle, { fauxServices = false } = {}) {
    if (this.pages.has(cle)) return (this.active = this.pages.get(cle));
    const mobile = this.largeur < 700;
    const contexte = await this.navigateur.newContext({ viewport: { width: this.largeur, height: mobile ? 844 : 900 }, isMobile: mobile, hasTouch: mobile, locale: "fr-FR", timezoneId: "Europe/Paris", ignoreHTTPSErrors: fauxServices });
    await contexte.addCookies([
      { name: "gn_apparence", value: `${this.theme === "clair" ? "light" : "dark"}.8b5cf6`, url: BASE },
      ...(cle ? [{ name: "authjs.session-token", value: await jeton(cle), url: BASE, httpOnly: true, sameSite: "Lax" }] : []),
    ]);
    // Aucun appel hors de la machine : tout hôte extérieur est coupé.
    if (!fauxServices) await contexte.route((url) => !["127.0.0.1", "localhost", new URL(BASE).hostname].includes(url.hostname) && /^https?:/.test(url.protocol), (route) => route.abort("aborted"));
    await contexte.addInitScript(() => {
      try { for (const cle of ["gn:whats-new-seen-at", "gn:app-update-seen-at"]) localStorage.setItem(cle, "2099-01-01T00:00:00.000Z"); } catch { /* stockage refusé : la fenêtre s'affichera */ }
    });
    const page = await contexte.newPage();
    page.setDefaultTimeout(this.lent ? 45_000 : 12_000);
    page.setDefaultNavigationTimeout(this.lent ? 90_000 : 30_000);
    if (this.lent) {
      const cdp = await contexte.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 300, downloadThroughput: 90_000, uploadThroughput: 45_000 });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }
    const noter = (texte) => { if (!BRUIT.some((b) => b.test(texte))) this.incidents.push(`[${cle ?? "visiteur"}] ${texte}`); };
    page.on("console", (m) => m.type() === "error" && noter(`console : ${m.text().slice(0, 300)} ${m.location().url.replace(BASE, "").slice(0, 160)}`));
    page.on("pageerror", (e) => noter(`erreur de page : ${e.message.slice(0, 300)}`));
    page.on("response", (r) => r.status() >= 500 && noter(`réponse ${r.status()} ${r.request().method()} ${r.url().replace(BASE, "").slice(0, 160)}`));
    page.on("dialog", (d) => d.accept().catch(() => {}));
    this.pages.set(cle, page);
    return (this.active = page);
  }

  /** Ouvre une adresse et vérifie qu'elle a bien répondu. */
  async aller(cle, adresse, { statut = 200 } = {}) {
    const page = await this.page(cle);
    const reponse = await page.goto(BASE + adresse);
    await page.waitForLoadState("networkidle", { timeout: this.lent ? 30_000 : 6_000 }).catch(() => {});
    if (statut !== null) egal(reponse?.status(), statut, `statut de ${adresse}`);
    // Une page « introuvable » peut répondre 200 : son écran d'attente est déjà parti.
    if (statut === 200) verifier(!/a rage quit/.test(await page.locator("body").innerText()), `${adresse} : page introuvable`);
    return page;
  }

  /** Erreurs volontairement provoquées par l'étape en cours (ex. page 404). */
  tolerer(...motifs) { this.attendus.push(...motifs); }

  async #controler() {
    const page = this.active;
    if (page && !page.isClosed()) {
      const etat = await page.evaluate(async () => {
        await Promise.race([Promise.all([...document.images].filter((i) => !i.complete && i.loading !== "lazy").map((i) => new Promise((ok) => { i.onload = i.onerror = ok; }))), new Promise((ok) => setTimeout(ok, 3000))]);
        const large = document.documentElement.scrollWidth - document.documentElement.clientWidth;
        const coupable = large > 1 ? [...document.querySelectorAll("body *")].filter((e) => !e.closest('.gn-ambient, [aria-hidden="true"]') && e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(-3).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 60)}`) : [];
        return { large, coupable, cassees: [...document.images].filter((i) => i.complete && !i.naturalWidth && i.currentSrc).map((i) => i.currentSrc.slice(0, 140)) };
      }).catch(() => null);
      if (etat?.large > 1) this.incidents.push(`débordement horizontal de ${etat.large} px sur ${page.url().replace(BASE, "")} (${etat.coupable.join(" ; ")})`);
      // Les images d'hôtes extérieurs sont coupées exprès : seules celles de l'appli comptent.
      for (const src of etat?.cassees ?? []) if (src.startsWith(BASE) && !/url=https?%3A/.test(src)) this.incidents.push(`image cassée ${src.replace(BASE, "")}`);
    }
    const restants = [...new Set(this.incidents)].filter((i) => !this.attendus.some((m) => m.test(i)));
    this.incidents = []; this.attendus = [];
    return restants;
  }

  /**
   * Une étape = une ligne OK/KO. L'étape rend ce qu'elle a constaté (texte court).
   * `besoins` du scénario : interrupteurs sans lesquels une étape n'a pas d'objet. Éteints, elle est comptée « sans objet », jamais OK ;
   * c'est 09-eteint.mjs qui vérifie alors que rien ne se voit, ne s'écrit ni ne part.
   */
  async etape(nom, faire) {
    const titre = `${this.scenario} › ${nom}`, eteints = (this.besoins[nom] ?? []).filter((b) => !allume(b));
    if (eteints.length) { this.bilan.sans++; console.log(`··  ${titre} : sans objet (${eteints.join(", ")} éteint)`); return; }
    let constat, erreur;
    try { constat = await faire(); } catch (e) { this.brut = e.message.replace(/\u001b\[\d+m/g, ""); erreur = e.message.replace(/\u001b\[\d+m/g, "").split("\n").filter(Boolean).slice(0, 5).join(" | ").slice(0, 600); }
    const incidents = await this.#controler();
    if (!erreur && incidents.length === 0) { this.bilan.ok++; console.log(`OK  ${titre}${constat ? ` : ${constat}` : ""}`); return; }
    const motif = [erreur, ...incidents].filter(Boolean).join(" ; ");
    let capture = "";
    if (this.active && !this.active.isClosed()) {
      mkdirSync(CAPTURES, { recursive: true });
      capture = join(CAPTURES, `${`${this.largeur}-${this.theme}-${titre}`.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/gi, "-").slice(0, 110)}.png`);
      await this.active.screenshot({ path: capture }).catch(() => { capture = "(capture impossible)"; });
    }
    console.log(`KO  ${titre} : ${motif}${capture ? `\n    adresse : ${this.active.url().replace(BASE, "")}\n    capture : ${capture}` : ""}`);
    this.bilan.ko.push(titre);
    const lignes = [...new Set((this.brut ?? "").split("\n").map((l) => l.trim()).filter((l) => /intercepts|not |stable|outside|detached/.test(l)))].slice(0, 5);
    const ecran = this.active && !this.active.isClosed() ? await this.active.evaluate(() => {
      const nom = (e) => e ? `${e.tagName.toLowerCase()}#${e.id}.${String(e.className?.baseVal ?? e.className).slice(0, 70)}` : "rien";
      const poses = [...document.querySelectorAll("body *")].filter((e) => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return (c.position === "fixed" || e.tagName === "DIALOG") && r.width > 40 && r.height > 30 && c.pointerEvents !== "none" && c.visibility !== "hidden" && c.display !== "none"; }).slice(0, 8).map((e) => { const r = e.getBoundingClientRect(); return `${nom(e)} [${[r.x, r.y, r.width, r.height].map(Math.round)}] « ${(e.innerText ?? "").replace(/\s+/g, " ").slice(0, 60)} »`; });
      return { poses, anime: document.getAnimations().filter((x) => x.playState === "running").length, texte: (document.querySelector("dialog[open]") ?? document.querySelector("main") ?? document.body).innerText.replace(/\s+/g, " ").slice(0, 700) };
    }).catch(() => null) : null;
    console.log(`    DIAG ${JSON.stringify({ lignes, ...ecran })}`); this.brut = "";
    if (!this.continuer) throw new Arret();
  }

  async fermer() { for (const page of this.pages.values()) await page.context().close().catch(() => {}); this.pages.clear(); this.active = null; }
}
export class Arret extends Error {}

/** Ferme la fenêtre de bienvenue d'un nouveau membre si elle est ouverte. */
export async function sansAccueil(page) {
  const plusTard = page.getByRole("button", { name: /^Plus tard/ });
  if (await plusTard.waitFor({ timeout: 2_500 }).then(() => true, () => false)) { await plusTard.click(); await plusTard.waitFor({ state: "hidden" }); }
}
/** Texte lisible du contenu principal. */
export const texte = async (page, zone = "main") => (await page.locator(zone).last().innerText()).replace(/\s+/g, " ");
/** Messages d'état affichés (succès ou refus). */
export const messages = async (page) => (await page.locator("[role=status],[role=alert]").allInnerTexts()).join(" / ").replace(/\s+/g, " ").trim();

const INTERRUPTEURS = fileURLToPath(new URL("../.etat/interrupteurs.txt", import.meta.url));
/** Réglages de l'appli en marche (écrits par recette/lancer.sh) ; `null` sans environnement Docker : tout est supposé allumé. */
export const reglages = existsSync(INTERRUPTEURS) ? new Map(readFileSync(INTERRUPTEURS, "utf8").split("\n").filter(Boolean).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)])) : null;
export const allume = (...noms) => noms.every((nom) => !reglages || reglages.get(nom) === "true");
/** Écritures vers le faux Discord depuis la ligne `depuis` du journal. */
export const FAUX = process.env.FAUX_URL || "http://127.0.0.1:3490";
export const journalFaux = async (depuis = 0, hote = "") => (await (await fetch(`${FAUX}/__journal?depuis=${depuis}${hote ? `&hote=${hote}` : ""}`)).json());
export const finJournal = async () => Math.max(0, ...(await journalFaux()).map((l) => l.n));

/** Identifiant du serveur principal, conservé d'un semis à l'autre. */
export const serveur = async () => (await db.community.findUniqueOrThrow({ where: { slug: "default" }, select: { id: true } })).id;
export const solde = async (cle) => (await db.communityMemberStats.findFirst({ where: { userId: id(cle), communityId: await serveur() } }))?.xpBalance ?? 0;
/** Remet la base au jeu de données de départ. */
export function semer(env = {}) {
  const lancer = () => execFileSync(process.execPath, [fileURLToPath(new URL("../donnees/semer.mjs", import.meta.url))], { env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "inherit"] });
  // Un travail différé de l'appli peut encore écrire au moment du semis : un second essai suffit.
  try { lancer(); } catch { lancer(); }
}
/** Redémarre l'appli Docker : ses limites par jour gardées en mémoire survivraient sinon au semis. Sans Docker, ne fait rien. */
export function redemarrer() {
  const commun = fileURLToPath(new URL("../commun.sh", import.meta.url));
  if (!existsSync(commun)) return;
  try { execFileSync("bash", ["-c", 'c=$1; set --; . "$c"; en_marche appli && dc restart appli && dc up -d --wait appli', "bash", commun], { stdio: "ignore" }); } catch { console.log("(appli non redémarrée : les limites par jour en mémoire sont conservées)"); }
}
/** Fait le geste sans l'envoyer : rend la requête prête à partir. */
export async function preparer(a, cle, adresse, geste) {
  const page = await a.aller(cle, adresse);
  let prise;
  const retenir = async (route) => {
    const r = route.request();
    if (r.method() !== "POST" || !(r.headers()["next-action"] || r.headers()["content-type"]?.startsWith("multipart/form-data"))) return route.fallback();
    const entetes = await r.allHeaders();
    prise ??= { url: r.url(), corps: r.postDataBuffer(), entetes: Object.fromEntries(Object.entries(entetes).filter(([n]) => !n.startsWith(":") && !["host", "content-length", "connection", "accept-encoding"].includes(n))) };
    return route.abort("aborted");
  };
  await page.route("**/*", retenir);
  await geste(page);
  await jusqua(() => prise, `requête de ${cle} sur ${adresse}`);
  await page.unroute("**/*", retenir);
  return prise;
}
/** Envoie toutes les requêtes au même instant ; aucune ne doit tomber en 5xx. */
export async function tirer(...requetes) {
  const statuts = await Promise.all(requetes.flat().map(async ({ url, corps, entetes }) => {
    const r = await fetch(url, { method: "POST", headers: entetes, body: corps, redirect: "manual" });
    await r.arrayBuffer();
    return r.status;
  }));
  await attendre(700); // le travail différé (after) se termine
  egal(statuts.filter((s) => s >= 500), [], "réponses 5xx");
  verifier(statuts.some((s) => s < 400), `aucune requête acceptée (${statuts.join(", ")})`);
  return statuts.length;
}
/** Dates et heures d'un formulaire, à l'heure de Paris. */
export function dansParis(ms) {
  const [jour, heure] = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(new Date(Date.now() + ms)).split(" ");
  return { jour, heure };
}
export const cartes = async (cle) => (await db.cardInventory.aggregate({ where: { userId: id(cle) }, _sum: { quantity: true } }))._sum.quantity ?? 0;
export const quantite = async (cle, cardId) => (await db.cardInventory.findFirst({ where: { userId: id(cle), cardId } }))?.quantity ?? 0;
export const boosters = async (cle) => (await db.boosterBalance.findFirst({ where: { userId: id(cle) } }))?.count ?? 0;

/** Ce qui doit rester vrai quoi qu'il arrive : rend la liste des écarts (vide = tout va bien). */
export async function ecarts() {
  const lignes = async (sql) => (await db.$queryRawUnsafe(sql)).map((l) => Object.values(l).map(String).join(" "));
  const tables = new Set((await db.$queryRawUnsafe(`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`)).map((t) => t.tablename));
  const regles = [
    ["solde d'XP différent du registre", ["CommunityMemberStats", "XpEvent"], `SELECT s."userId", s."xpBalance", COALESCE(e.t, 0) FROM "CommunityMemberStats" s LEFT JOIN (SELECT "communityId", "userId", SUM(amount) t FROM "XpEvent" GROUP BY 1, 2) e USING ("communityId", "userId") WHERE s."xpBalance" <> COALESCE(e.t, 0)`],
    ["solde d'XP négatif", ["CommunityMemberStats"], `SELECT "userId", "xpBalance" FROM "CommunityMemberStats" WHERE "xpBalance" < 0`],
    ["stock de cartes négatif", ["CardInventory"], `SELECT "userId", "cardId", quantity FROM "CardInventory" WHERE quantity < 0`],
    ["fragments négatifs", ["FragmentBalance"], `SELECT "userId", rarity, amount FROM "FragmentBalance" WHERE amount < 0`],
    ["boosters : réserve différente du registre moins les ouvertures", ["BoosterBalance", "BoosterLedger", "BoosterOpening"], `SELECT b."userId", b.count, (SELECT COUNT(*) FROM "BoosterLedger" l WHERE l."userId" = b."userId" AND l."communityId" = b."communityId") - (SELECT COUNT(*) FROM "BoosterOpening" o WHERE o."userId" = b."userId" AND o."communityId" = b."communityId") AS attendu FROM "BoosterBalance" b WHERE b.count < 0 OR b.count <> (SELECT COUNT(*) FROM "BoosterLedger" l WHERE l."userId" = b."userId" AND l."communityId" = b."communityId") - (SELECT COUNT(*) FROM "BoosterOpening" o WHERE o."userId" = b."userId" AND o."communityId" = b."communityId")`],
    ["gain d'XP en double", ["XpEvent"], `SELECT "userId", reason, "sourceId", COUNT(*) FROM "XpEvent" WHERE "sourceId" IS NOT NULL AND amount > 0 GROUP BY "communityId", 1, 2, 3 HAVING COUNT(*) > 1`],
    ["vote en double", ["Vote"], `SELECT "userId", "proposalId", COUNT(*) FROM "Vote" GROUP BY 1, 2 HAVING COUNT(*) > 1`],
    ["joueur dans deux familles", ["CommunityTeamMember"], `SELECT "userId", COUNT(*) FROM "CommunityTeamMember" GROUP BY "communityId", 1 HAVING COUNT(*) > 1`],
  ];
  const trouves = [];
  for (const [nom, requises, sql] of regles) {
    if (!requises.every((t) => tables.has(t))) continue;
    for (const l of await lignes(sql)) trouves.push(`${nom} : ${l}`);
  }
  return trouves;
}
