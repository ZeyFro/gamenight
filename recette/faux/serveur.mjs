// Faux services de la recette. HTTPS 443 : les hôtes imités, reconnus par l'en-tête Host. HTTP 3490 : la commande.
//   GET    /__journal[?hote=&methode=&chemin=regex&depuis=n]   DELETE /__journal
//   GET    /__pannes   POST /__pannes {hote, methode, chemin (regex), statut, corps, fois, delaiMs, coupure}   DELETE
//   GET    /__etat     PUT  /__etat {discord:{…}, services:{…}} (fusion)   DELETE (état de départ)
//   POST   /__interaction {…interaction, options d'envoi dans `_`}   → réponse de l'appli
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { setTimeout as attendre } from "node:timers/promises";
import { HOTES, reinitialiserServices, services } from "./autres.mjs";
import * as faux from "./discord.mjs";
import { flocon } from "./outils.mjs";

const APPLI = process.env.APPLI_URL ?? "http://appli:3000";
const SECRETS = process.env.SECRETS ?? "/secrets";
const CORPS_MAX = 20_000_000, JOURNAL_MAX = 5000;

// --- Clés de test, créées au premier démarrage du volume et jamais commitées.
if (!existsSync(`${SECRETS}/discord.cle`)) {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  writeFileSync(`${SECRETS}/discord.cle`, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  writeFileSync(`${SECRETS}/discord.pub`, publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex"), { mode: 0o644 });
}
if (!existsSync(`${SECRETS}/vapid.pub`)) {
  const jwk = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ format: "jwk" });
  writeFileSync(`${SECRETS}/vapid.cle`, jwk.d, { mode: 0o644 });
  writeFileSync(`${SECRETS}/vapid.pub`, Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, "base64url"), Buffer.from(jwk.y, "base64url")]).toString("base64url"), { mode: 0o644 });
}
const cleDiscord = createPrivateKey(readFileSync(`${SECRETS}/discord.cle`));
const cleEtrangere = generateKeyPairSync("ed25519").privateKey;
if (createPublicKey(cleDiscord).asymmetricKeyType !== "ed25519") throw new Error("Clé Discord de test illisible");

let journal = [], numero = 0, pannes = [];
faux.reinitialiser();

async function lire(requete) {
  const morceaux = [];
  let taille = 0;
  for await (const m of requete) {
    if ((taille += m.length) > CORPS_MAX) throw new Error("corps trop gros");
    morceaux.push(m);
  }
  return Buffer.concat(morceaux);
}
function interpreter(brut, type = "") {
  if (!brut.length) return undefined;
  try {
    if (type.includes("json")) return JSON.parse(brut);
    if (type.includes("form-urlencoded")) return Object.fromEntries(new URLSearchParams(brut.toString()));
  } catch { /* corps annoncé en JSON mais illisible : gardé tel quel dans le journal */ }
  return undefined;
}
function envoyer(reponse, { statut, corps, entetes = {} }) {
  if (corps === undefined) return reponse.writeHead(statut, entetes).end();
  const brut = Buffer.isBuffer(corps) || typeof corps === "string" ? corps : JSON.stringify(corps);
  reponse.writeHead(statut, { "content-type": "application/json", "content-length": Buffer.byteLength(brut), ...entetes }).end(brut);
}

/** Première panne qui correspond ; `fois` décompte (0 = tant qu'elle n'est pas retirée). */
function panne(req) {
  const p = pannes.find((x) => (!x.hote || x.hote === req.hote) && (!x.methode || x.methode === req.methode) && (!x.chemin || new RegExp(x.chemin).test(req.url)));
  if (p && p.fois > 0 && --p.fois === 0) pannes = pannes.filter((x) => x !== p);
  return p;
}

async function service(requete, reponse) {
  const url = new URL(requete.url, "https://x");
  const brut = await lire(requete);
  const req = { hote: (requete.headers.host ?? "").replace(/:\d+$/, "").toLowerCase(), methode: requete.method, chemin: url.pathname, url: requete.url, query: url.searchParams, entetes: requete.headers, brut, corps: interpreter(brut, requete.headers["content-type"]) };
  const ligne = { n: ++numero, date: new Date().toISOString(), hote: req.hote, methode: req.methode, chemin: req.chemin, requete: Object.fromEntries(url.searchParams), corps: req.corps ?? (brut.length ? (brut.length < 4000 && !brut.includes(0) ? brut.toString() : `(${brut.length} octets)`) : undefined), auth: requete.headers.authorization?.split(" ")[0] };
  journal.push(ligne);
  if (journal.length > JOURNAL_MAX) journal = journal.slice(-JOURNAL_MAX);

  const p = panne(req);
  if (p?.delaiMs) await attendre(p.delaiMs);
  if (p?.coupure) {
    ligne.statut = "coupure";
    return requete.socket.destroy();
  }
  let sortie;
  if (p?.statut) {
    const corps = p.corps ?? (req.hote === "discord.com" ? (faux.PANNES_DISCORD[p.statut] ?? { message: `Panne ${p.statut}`, code: 0 }) : { error: `panne ${p.statut}` });
    sortie = { statut: p.statut, corps, entetes: p.statut === 429 ? { "retry-after": String(corps.retry_after ?? 2) } : {} };
    ligne.panne = true;
  } else if (/(^|\.)discord(app)?\.(com|net|gg)$/.test(req.hote)) sortie = faux.discord(req);
  else sortie = HOTES[req.hote]?.(req) ?? { statut: 404, corps: { error: `hôte non imité : ${req.hote}` }, inconnu: true };
  ligne.statut = sortie.statut;
  if (sortie.inconnu) ligne.inconnu = true; // adresse que le faux service ne connaît pas : à ajouter ici
  envoyer(reponse, sortie);
}

/** Signe et envoie une interaction comme Discord, puis attend l'éventuelle réponse différée. */
async function interaction(corps) {
  const { _: options = {}, ...recue } = corps;
  const token = recue.token ?? `interaction-${flocon()}`;
  const envoi = { version: 1, id: flocon(), application_id: faux.BOT, token, ...recue };
  faux.etat.interactions[token] = { id: flocon(), channel_id: envoi.channel_id ?? "0", content: "", embeds: [], components: [], author: faux.etat.utilisateurs[faux.BOT] };
  const brut = JSON.stringify(envoi);
  const horodatage = String(Math.floor(Date.now() / 1000) - (options.ageSecondes ?? 0));
  const signature = sign(null, Buffer.from(horodatage + brut), options.mauvaiseSignature ? cleEtrangere : cleDiscord).toString("hex");
  const debut = performance.now();
  const reponse = await fetch(`${APPLI}${options.chemin ?? "/api/discord/interactions"}`, { method: "POST", headers: { "content-type": "application/json", "x-signature-ed25519": signature, "x-signature-timestamp": horodatage }, body: brut, signal: AbortSignal.timeout(30_000) });
  const texte = await reponse.text();
  const resultat = { statut: reponse.status, ms: Math.round(performance.now() - debut), corps: texte ? JSON.parse(texte) : null };
  // Types 5 et 6 : réponse promise ; Discord affiche « réfléchit… » jusqu'au PATCH @original.
  if ([5, 6].includes(resultat.corps?.type)) {
    const limite = performance.now() + (options.attendreMs ?? 10_000);
    while (!faux.etat.interactions[token].edited_timestamp && performance.now() < limite) await attendre(50);
    const { content, embeds, components, edited_timestamp } = faux.etat.interactions[token];
    resultat.reponseDifferee = edited_timestamp ? { content, embeds, components } : null;
  }
  return resultat;
}

async function commande(requete, reponse) {
  const url = new URL(requete.url, "http://x");
  const cle = `${requete.method} ${url.pathname}`;
  const brut = await lire(requete);
  const corps = brut.length ? JSON.parse(brut) : {};
  const ok = (valeur) => envoyer(reponse, { statut: 200, corps: valeur });
  switch (cle) {
    case "GET /__sante": return ok({ ok: true, date: new Date().toISOString() });
    case "GET /__journal": {
      const q = url.searchParams, motif = q.get("chemin") && new RegExp(q.get("chemin"));
      return ok(journal.filter((l) => (!q.get("hote") || l.hote === q.get("hote")) && (!q.get("methode") || l.methode === q.get("methode")) && (!motif || motif.test(l.chemin)) && l.n > Number(q.get("depuis") ?? 0)));
    }
    case "DELETE /__journal": journal = []; return ok({ ok: true });
    case "GET /__pannes": return ok(pannes);
    case "POST /__pannes": {
      if (!corps.statut && !corps.delaiMs && !corps.coupure) return envoyer(reponse, { statut: 400, corps: { erreur: "statut, delaiMs ou coupure obligatoire" } });
      if (corps.chemin) new RegExp(corps.chemin);
      pannes.push({ ...corps, fois: corps.fois ?? 1 });
      return ok(pannes);
    }
    case "DELETE /__pannes": pannes = []; return ok({ ok: true });
    case "GET /__etat": return ok({ discord: faux.etat, services: { ...services, fichiers: Object.fromEntries(Object.entries(services.fichiers).map(([n, f]) => [n, { type: f.type, octets: f.octets.length, url: f.url }])) } });
    case "PUT /__etat":
      if (corps.discord) faux.fusionner(faux.etat, corps.discord);
      if (corps.services?.steam) faux.fusionner(services.steam, corps.services.steam);
      return ok({ ok: true });
    case "DELETE /__etat": faux.reinitialiser(); reinitialiserServices(); pannes = []; return ok({ ok: true });
    case "POST /__interaction": return ok(await interaction(corps));
    default: return envoyer(reponse, { statut: 404, corps: { erreur: `inconnu : ${cle}` } });
  }
}

const proteger = (fn) => (requete, reponse) => fn(requete, reponse).catch((erreur) => {
  console.error(requete.method, requete.headers.host, requete.url, erreur);
  if (!reponse.headersSent) envoyer(reponse, { statut: 500, corps: { erreur: String(erreur?.message ?? erreur) } });
});
https.createServer({ cert: readFileSync(`${SECRETS}/serveur.crt`), key: readFileSync(`${SECRETS}/serveur.cle`) }, proteger(service)).listen(Number(process.env.PORT_TLS ?? 443));
http.createServer(proteger(commande)).listen(Number(process.env.PORT ?? 3490), () => console.log("Faux services prêts."));
