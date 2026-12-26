// Faux Discord : REST v10, OAuth2, webhooks et réponses d'interaction. L'état vit en mémoire (GET/PUT /__etat).
import { existsSync, readFileSync } from "node:fs";
import { echapper, flocon, html, image, json, vide } from "./outils.mjs";

export const BOT = "900000000000000100";
export const SERVEUR = "900000000000000001";
export const AUTRE_SERVEUR = "900000000000000002";
/** Joueurs 1 à 20 : 200000000000000001 … 200000000000000020. */
export const joueur = (n) => `2000000000000000${String(n).padStart(2, "0")}`;

const LECTURE_ECRITURE = "8933531975744"; // toutes les permissions utiles, sans Administrateur
const FICHIER = "/donnees/discord.json";

const salon = (id, name, type, guild_id, extra = {}) => ({ id, name, type, guild_id, position: 0, parent_id: null, topic: null, permission_overwrites: [], ...extra });
const role = (id, name, position, permissions = "0", extra = {}) => ({ id, name, position, permissions, managed: false, color: 0, hoist: false, mentionable: false, ...extra });

function etatInitial() {
  const utilisateurs = { [BOT]: { id: BOT, username: "gamenight-recette", global_name: "GameNight (recette)", avatar: null, bot: true } };
  const membres = { [SERVEUR]: {}, [AUTRE_SERVEUR]: {} };
  for (let n = 1; n <= 20; n++) {
    const id = joueur(n);
    utilisateurs[id] = { id, username: `joueur${n}`, global_name: `Joueur ${n}`, avatar: null, discriminator: "0", email: `joueur${n}@recette.test`, verified: true };
    const membre = { nick: null, roles: [], joined_at: "2026-01-15T20:00:00.000Z", premium_since: n === 3 ? "2026-06-01T10:00:00.000Z" : null, pending: false };
    // 1 à 17 : serveur principal ; 16 à 20 : autre serveur (16 et 17 sont dans les deux).
    if (n <= 17) membres[SERVEUR][id] = { ...membre, roles: n === 3 ? ["900000000000000401"] : [] };
    if (n >= 16) membres[AUTRE_SERVEUR][id] = { ...membre };
  }
  for (const serveur of [SERVEUR, AUTRE_SERVEUR]) membres[serveur][BOT] = { nick: null, roles: [serveur === SERVEUR ? "900000000000000400" : "900000000000000450"], joined_at: "2026-01-01T00:00:00.000Z", premium_since: null, pending: false };
  const salons = {};
  const ajouter = (...s) => s.forEach((x) => (salons[x.id] = x));
  const base = "9000000000000002";
  ajouter(
    ...[["01", "soirées"], ["02", "tournois"], ["03", "photos"], ["04", "staff"], ["05", "preuves"], ["06", "général"], ["07", "bienvenue"], ["08", "commandes"], ["09", "hall-of-fame"]].map(([n, nom]) => salon(base + n, nom, 0, SERVEUR)),
    salon(`${base}10`, "Équipes", 4, SERVEUR),
    salon(`${base}11`, "Vocal 1", 2, SERVEUR),
    salon(`${base}12`, "Vocal 2", 2, SERVEUR),
    salon(`${base}13`, "recherche-joueurs", 15, SERVEUR, { available_tags: [{ id: "900000000000000501", name: "Coop" }, { id: "900000000000000502", name: "Compétitif" }] }),
    salon(`${base}51`, "général", 0, AUTRE_SERVEUR),
    salon(`${base}52`, "Vocal", 2, AUTRE_SERVEUR),
  );
  return {
    serveurs: {
      [SERVEUR]: { id: SERVEUR, name: "La Tour (recette)", icon: null, owner_id: joueur(1), roles: [role(SERVEUR, "@everyone", 0, "104324673"), role("900000000000000401", "Irregular", 1), role("900000000000000402", "Champion", 2), role("900000000000000400", "GameNight", 50, LECTURE_ECRITURE, { managed: true })] },
      [AUTRE_SERVEUR]: { id: AUTRE_SERVEUR, name: "Autre serveur (recette)", icon: null, owner_id: joueur(18), roles: [role(AUTRE_SERVEUR, "@everyone", 0, "104324673"), role("900000000000000450", "GameNight", 50, LECTURE_ECRITURE, { managed: true })] },
    },
    utilisateurs, membres, salons,
    messages: {}, // salon → [messages, du plus ancien au plus récent]
    membresFil: {}, // fil → [identifiants]
    vocal: {}, // "serveur/membre" → salon
    connexions: {}, // membre → [{type, id, name}]
    commandes: {}, // "global" ou serveur → [commandes]
    interactions: {}, // jeton → message de réponse
    mpFermes: [], // membres qui refusent les MP (403, code 50007)
    codes: {}, jetons: {}, // OAuth
  };
}

/** Fusion profonde ; `null` efface une clé ; un tableau remplace l'ancien. */
export function fusionner(cible, ajout) {
  for (const [cle, valeur] of Object.entries(ajout)) {
    if (cle === "__proto__" || cle === "constructor") continue;
    if (valeur === null && typeof cible[cle] === "object") delete cible[cle];
    else if (valeur && typeof valeur === "object" && !Array.isArray(valeur) && cible[cle] && typeof cible[cle] === "object") fusionner(cible[cle], valeur);
    else cible[cle] = valeur;
  }
  return cible;
}

export let etat = etatInitial();
export function reinitialiser() {
  etat = etatInitial();
  if (existsSync(FICHIER)) fusionner(etat, JSON.parse(readFileSync(FICHIER, "utf8")));
}

const erreur = (statut, code, message) => json(statut, { message, code });
const INCONNU = { salon: () => erreur(404, 10003, "Unknown Channel"), serveur: () => erreur(404, 10004, "Unknown Guild"), membre: () => erreur(404, 10007, "Unknown Member"), message: () => erreur(404, 10008, "Unknown Message"), role: () => erreur(404, 10011, "Unknown Role"), utilisateur: () => erreur(404, 10013, "Unknown User") };

const estFil = (s) => [10, 11, 12].includes(s?.type);
function creerMessage(salonId, corps, auteur = etat.utilisateurs[BOT]) {
  const message = { id: flocon(), channel_id: salonId, type: 0, content: corps.content ?? "", embeds: corps.embeds ?? [], components: corps.components ?? [], attachments: [], author: auteur, timestamp: new Date().toISOString(), edited_timestamp: null, allowed_mentions: corps.allowed_mentions };
  (etat.messages[salonId] ??= []).push(message);
  return message;
}
function creerFil(parent, corps, type, id = flocon()) {
  const fil = salon(id, corps.name, type, parent.guild_id, { parent_id: parent.id, owner_id: BOT, applied_tags: corps.applied_tags ?? [], thread_metadata: { archived: false, locked: false, auto_archive_duration: corps.auto_archive_duration ?? 1440, archive_timestamp: new Date().toISOString() } });
  etat.salons[id] = fil;
  etat.membresFil[id] = [BOT];
  return fil;
}
/** Limites réelles de Discord : un message trop long ou vide y est refusé (400, code 50035 ou 50006). */
function refusContenu(corps) {
  if ((corps.content?.length ?? 0) > 2000) return json(400, { code: 50035, message: "Invalid Form Body", errors: { content: { _errors: [{ code: "BASE_TYPE_MAX_LENGTH", message: "Must be 2000 or fewer in length." }] } } });
  const embeds = corps.embeds ?? [];
  if (embeds.length > 10 || embeds.some((e) => (e.title?.length ?? 0) > 256 || (e.description?.length ?? 0) > 4096 || (e.fields?.length ?? 0) > 25 || e.fields?.some((f) => !f.name || !f.value || f.name.length > 256 || f.value.length > 1024))) return json(400, { code: 50035, message: "Invalid Form Body", errors: { embeds: {} } });
  const rangees = corps.components ?? [];
  if (rangees.length > 5 || rangees.some((r) => (r.components?.length ?? 0) > 5 || r.components?.some((c) => (c.custom_id?.length ?? 0) > 100 || (c.label?.length ?? 0) > 80))) return json(400, { code: 50035, message: "Invalid Form Body", errors: { components: {} } });
  return null;
}

const utilisateurDe = (req) => {
  const jeton = /^Bearer (.+)$/.exec(req.entetes.authorization ?? "")?.[1];
  return jeton ? etat.utilisateurs[etat.jetons[jeton]?.membre] : undefined;
};
const estBot = (req) => /^Bot .+/.test(req.entetes.authorization ?? "");
const vueMembre = (serveur, id) => {
  const m = etat.membres[serveur]?.[id];
  return m && { ...m, user: etat.utilisateurs[id] ?? { id, username: `inconnu-${id}` } };
};
const page = (liste, req) => {
  const apres = req.query.get("after");
  return liste.filter((x) => !apres || BigInt(x.id) > BigInt(apres)).sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1)).slice(0, Number(req.query.get("limit") ?? 200));
};

const routes = [];
const r = (methode, chemin, fn, public_ = false) => routes.push({ methode, public_, fn, motif: new RegExp(`^${chemin.replace(/:([a-z]+)/g, "(?<$1>[^/]+)")}$`) });

// --- OAuth2
r("GET", "/oauth2/authorize", (req) => {
  const q = req.query;
  if (!q.get("redirect_uri")) return html("redirect_uri manquant", 400);
  const membre = q.get("membre");
  if (membre) {
    const code = flocon();
    etat.codes[code] = { membre, scope: q.get("scope") ?? "identify" };
    const retour = new URL(q.get("redirect_uri"));
    retour.searchParams.set("code", code);
    if (q.get("state")) retour.searchParams.set("state", q.get("state"));
    return { statut: 302, entetes: { location: retour.href } };
  }
  const lien = (id) => { const u = new URLSearchParams(q); u.set("membre", id); return `/oauth2/authorize?${u}`; };
  const refus = new URL(q.get("redirect_uri"));
  refus.searchParams.set("error", "access_denied");
  if (q.get("state")) refus.searchParams.set("state", q.get("state"));
  return html(`<h1>Faux Discord</h1><p>Se connecter en tant que :</p><ul>${Object.values(etat.utilisateurs).filter((u) => !u.bot).map((u) => `<li><a href="${echapper(lien(u.id))}">${echapper(u.global_name ?? u.username)}</a> <small>${echapper(u.id)}</small></li>`).join("")}</ul><p><a href="${echapper(refus.href)}">Refuser</a></p>`);
}, true);
r("POST", "/oauth2/token", (req) => {
  const c = req.corps ?? {};
  let origine;
  if (c.grant_type === "refresh_token") {
    origine = Object.values(etat.jetons).find((j) => j.refresh === c.refresh_token);
    if (origine) for (const [k, j] of Object.entries(etat.jetons)) if (j === origine) delete etat.jetons[k]; // rotation, comme Discord
  } else {
    origine = etat.codes[c.code];
    delete etat.codes[c.code]; // usage unique
  }
  if (!origine) return json(400, { error: "invalid_grant" });
  const acces = `acces-${origine.membre}-${flocon()}`, refresh = `refresh-${origine.membre}-${flocon()}`;
  etat.jetons[acces] = { membre: origine.membre, scope: origine.scope, refresh };
  return json(200, { access_token: acces, refresh_token: refresh, token_type: "Bearer", expires_in: 604800, scope: origine.scope });
}, true);
r("POST", "/oauth2/token/revoke", () => json(200, {}), true);

// --- Utilisateurs
r("GET", "/users/@me", (req) => json(200, utilisateurDe(req) ?? etat.utilisateurs[BOT]));
r("GET", "/users/@me/guilds", (req) => {
  const u = utilisateurDe(req)?.id ?? BOT;
  return json(200, page(Object.values(etat.serveurs).filter((s) => etat.membres[s.id]?.[u]).map(({ id, name, icon, owner_id }) => ({ id, name, icon, owner: owner_id === u, permissions: "0" })), req));
});
r("GET", "/users/@me/connections", (req) => json(200, etat.connexions[utilisateurDe(req)?.id] ?? []));
r("POST", "/users/@me/channels", (req) => {
  const id = req.corps?.recipient_id;
  if (!etat.utilisateurs[id]) return INCONNU.utilisateur();
  const existant = Object.values(etat.salons).find((s) => s.type === 1 && s.recipient_id === id);
  if (existant) return json(200, existant);
  const mp = { id: flocon(), type: 1, recipient_id: id, recipients: [etat.utilisateurs[id]] };
  etat.salons[mp.id] = mp;
  return json(200, mp);
});
r("GET", "/users/:u", (req, { u }) => (etat.utilisateurs[u] ? json(200, etat.utilisateurs[u]) : INCONNU.utilisateur()));

// --- Serveurs
r("GET", "/guilds/:s", (req, { s }) => (etat.serveurs[s] ? json(200, etat.serveurs[s]) : INCONNU.serveur()));
r("GET", "/guilds/:s/channels", (req, { s }) => (etat.serveurs[s] ? json(200, Object.values(etat.salons).filter((c) => c.guild_id === s && !estFil(c))) : INCONNU.serveur()));
r("POST", "/guilds/:s/channels", (req, { s }) => {
  if (!etat.serveurs[s]) return INCONNU.serveur();
  const nouveau = salon(flocon(), req.corps.name, req.corps.type ?? 0, s, req.corps);
  etat.salons[nouveau.id] = nouveau;
  return json(201, nouveau);
});
r("GET", "/guilds/:s/roles", (req, { s }) => (etat.serveurs[s] ? json(200, etat.serveurs[s].roles) : INCONNU.serveur()));
r("POST", "/guilds/:s/roles", (req, { s }) => {
  if (!etat.serveurs[s]) return INCONNU.serveur();
  const nouveau = role(flocon(), req.corps?.name ?? "new role", 1, req.corps?.permissions ?? "0", { color: req.corps?.color ?? 0 });
  etat.serveurs[s].roles.push(nouveau);
  return json(200, nouveau);
});
r("GET", "/guilds/:s/members", (req, { s }) => (etat.serveurs[s] ? json(200, page(Object.keys(etat.membres[s]).map((id) => ({ id })), req).map(({ id }) => vueMembre(s, id))) : INCONNU.serveur()));
r("GET", "/guilds/:s/members/:u", (req, { s, u }) => {
  if (!etat.serveurs[s]) return INCONNU.serveur();
  const m = vueMembre(s, u);
  return m ? json(200, m) : INCONNU.membre();
});
const roleMembre = (ajout) => (req, { s, u, x }) => {
  const m = etat.membres[s]?.[u];
  if (!m) return INCONNU.membre();
  if (!etat.serveurs[s].roles.some((y) => y.id === x)) return INCONNU.role();
  m.roles = m.roles.filter((y) => y !== x);
  if (ajout) m.roles.push(x);
  return vide();
};
r("PUT", "/guilds/:s/members/:u/roles/:x", roleMembre(true));
r("DELETE", "/guilds/:s/members/:u/roles/:x", roleMembre(false));
r("GET", "/guilds/:s/threads/active", (req, { s }) => json(200, { threads: Object.values(etat.salons).filter((c) => c.guild_id === s && estFil(c) && !c.thread_metadata.archived), members: [] }));
r("GET", "/guilds/:s/voice-states/:u", (req, { s, u }) => {
  const channel_id = etat.vocal[`${s}/${u}`];
  return channel_id ? json(200, { guild_id: s, user_id: u, channel_id }) : erreur(404, 10065, "Unknown Voice State");
});

// --- Salons, fils et messages
r("GET", "/channels/:c", (req, { c }) => (etat.salons[c] ? json(200, etat.salons[c]) : INCONNU.salon()));
r("PATCH", "/channels/:c", (req, { c }) => {
  const s = etat.salons[c];
  if (!s) return INCONNU.salon();
  const { archived, locked, ...reste } = req.corps ?? {};
  Object.assign(s, reste);
  if (s.thread_metadata) Object.assign(s.thread_metadata, archived === undefined ? {} : { archived }, locked === undefined ? {} : { locked });
  return json(200, s);
});
r("DELETE", "/channels/:c", (req, { c }) => {
  const s = etat.salons[c];
  if (!s) return INCONNU.salon();
  delete etat.salons[c];
  return json(200, s);
});
r("GET", "/channels/:c/messages", (req, { c }) => (etat.salons[c] ? json(200, (etat.messages[c] ?? []).slice(-Number(req.query.get("limit") ?? 50)).reverse()) : INCONNU.salon()));
r("POST", "/channels/:c/messages", (req, { c }) => {
  const s = etat.salons[c];
  if (!s) return INCONNU.salon();
  if (s.type === 1 && etat.mpFermes.includes(s.recipient_id)) return erreur(403, 50007, "Cannot send messages to this user");
  const refus = refusContenu(req.corps);
  if (refus) return refus;
  if (!req.corps.content && !req.corps.embeds?.length) return erreur(400, 50006, "Cannot send an empty message");
  if (s.thread_metadata) s.thread_metadata.archived = false;
  return json(200, creerMessage(c, req.corps));
});
const trouver = (c, m) => (etat.messages[c] ?? []).find((x) => x.id === m);
r("GET", "/channels/:c/messages/:m", (req, { c, m }) => (trouver(c, m) ? json(200, trouver(c, m)) : INCONNU.message()));
r("PATCH", "/channels/:c/messages/:m", (req, { c, m }) => {
  const message = trouver(c, m);
  if (!message) return INCONNU.message();
  const refus = refusContenu(req.corps);
  if (refus) return refus;
  Object.assign(message, req.corps, { edited_timestamp: new Date().toISOString() });
  return json(200, message);
});
r("DELETE", "/channels/:c/messages/:m", (req, { c, m }) => {
  if (!trouver(c, m)) return INCONNU.message();
  etat.messages[c] = etat.messages[c].filter((x) => x.id !== m);
  return vide();
});
r("POST", "/channels/:c/messages/:m/threads", (req, { c, m }) => {
  if (!etat.salons[c]) return INCONNU.salon();
  if (!trouver(c, m)) return INCONNU.message();
  if (etat.salons[m]) return erreur(400, 160004, "A thread has already been created for this message");
  return json(201, creerFil(etat.salons[c], req.corps, 11, m));
});
r("POST", "/channels/:c/threads", (req, { c }) => {
  const parent = etat.salons[c];
  if (!parent) return INCONNU.salon();
  const fil = creerFil(parent, req.corps, parent.type === 15 ? 11 : (req.corps.type ?? 12));
  const message = req.corps.message && creerMessage(fil.id, req.corps.message);
  return json(201, message ? { ...fil, message } : fil);
});
r("GET", "/channels/:c/threads/archived/public", (req, { c }) => json(200, { threads: Object.values(etat.salons).filter((s) => s.parent_id === c && s.type === 11 && s.thread_metadata.archived), members: [], has_more: false }));
r("PUT", "/channels/:c/thread-members/:u", (req, { c, u }) => {
  if (!estFil(etat.salons[c])) return INCONNU.salon();
  etat.membresFil[c] = [...new Set([...(etat.membresFil[c] ?? []), u])];
  return vide();
});
r("DELETE", "/channels/:c/thread-members/:u", (req, { c, u }) => {
  if (!estFil(etat.salons[c])) return INCONNU.salon();
  etat.membresFil[c] = (etat.membresFil[c] ?? []).filter((x) => x !== u);
  return vide();
});
r("PUT", "/channels/:c/permissions/:u", (req, { c, u }) => {
  const s = etat.salons[c];
  if (!s) return INCONNU.salon();
  s.permission_overwrites = [...s.permission_overwrites.filter((p) => p.id !== u), { id: u, type: 1, allow: "0", deny: "0", ...req.corps }];
  return vide();
});
r("DELETE", "/channels/:c/permissions/:u", (req, { c, u }) => {
  const s = etat.salons[c];
  if (!s) return INCONNU.salon();
  s.permission_overwrites = s.permission_overwrites.filter((p) => p.id !== u);
  return vide();
});

// --- Commandes (enregistrement), passerelle
const commandes = (cle, req) => {
  const liste = (etat.commandes[cle] ??= []);
  if (req.methode === "GET") return json(200, liste);
  if (req.methode === "PUT") return json(200, (etat.commandes[cle] = req.corps.map((x) => ({ id: flocon(), application_id: BOT, version: flocon(), ...x }))));
  const nouvelle = { id: liste.find((x) => x.name === req.corps.name)?.id ?? flocon(), application_id: BOT, version: flocon(), ...req.corps };
  etat.commandes[cle] = [...liste.filter((x) => x.name !== nouvelle.name), nouvelle];
  return json(200, nouvelle);
};
const commande = (cle, id, req) => {
  const trouvee = (etat.commandes[cle] ?? []).find((x) => x.id === id);
  if (!trouvee) return erreur(404, 10063, "Unknown application command");
  if (req.methode === "DELETE") etat.commandes[cle] = etat.commandes[cle].filter((x) => x !== trouvee);
  else Object.assign(trouvee, req.corps);
  return req.methode === "DELETE" ? vide() : json(200, trouvee);
};
for (const m of ["GET", "PUT", "POST"]) {
  r(m, "/applications/:a/commands", (req) => commandes("global", req));
  r(m, "/applications/:a/guilds/:s/commands", (req, { s }) => commandes(s, req));
}
for (const m of ["GET", "PATCH", "DELETE"]) {
  r(m, "/applications/:a/commands/:x", (req, { x }) => commande("global", x, req));
  r(m, "/applications/:a/guilds/:s/commands/:x", (req, { s, x }) => commande(s, x, req));
}
r("GET", "/applications/@me", () => json(200, { id: BOT, name: "GameNight (recette)" }));
r("GET", "/oauth2/applications/@me", () => json(200, { id: BOT, name: "GameNight (recette)" }));
r("GET", "/gateway/bot", () => json(200, { url: "wss://gateway.discord.gg", shards: 1, session_start_limit: { total: 1000, remaining: 999, reset_after: 0, max_concurrency: 1 } }));

// --- Webhooks : annonces (jeton de webhook) et réponses d'interaction (jeton d'interaction)
r("POST", "/webhooks/:w/:j", (req, { w, j }) => {
  const refus = refusContenu(req.corps);
  if (refus) return refus;
  if (etat.interactions[j]) return json(200, creerMessage(etat.interactions[j].channel_id, req.corps));
  const message = creerMessage(`webhook-${w}`, req.corps);
  return req.query.get("wait") === "true" ? json(200, message) : vide();
}, true);
r("PATCH", "/webhooks/:w/:j/messages/@original", (req, { j }) => {
  const reponse = etat.interactions[j];
  if (!reponse) return erreur(404, 10015, "Unknown Webhook");
  const refus = refusContenu(req.corps);
  if (refus) return refus;
  Object.assign(reponse, req.corps, { edited_timestamp: new Date().toISOString() });
  return json(200, reponse);
}, true);

export const PANNES_DISCORD = { 401: { code: 0, message: "401: Unauthorized" }, 403: { code: 50013, message: "Missing Permissions" }, 404: { code: 10003, message: "Unknown Channel" }, 429: { message: "You are being rate limited.", retry_after: 2, global: false }, 500: { code: 0, message: "500: Internal Server Error" } };

export function discord(req) {
  if (req.hote !== "discord.com" && req.hote !== "discordapp.com") return image(req.chemin); // cdn, media
  const chemin = req.chemin.replace(/^\/api(\/v\d+)?(?=\/)/, "").replace(/\/$/, "");
  for (const { methode, motif, fn, public_ } of routes) {
    const trouve = methode === req.methode && motif.exec(chemin);
    if (!trouve) continue;
    if (!public_ && !estBot(req) && !utilisateurDe(req)) return erreur(401, 0, "401: Unauthorized");
    return fn(req, Object.fromEntries(Object.entries(trouve.groups ?? {}).map(([k, v]) => [k, decodeURIComponent(v)])));
  }
  return { ...erreur(404, 0, "404: Not Found"), inconnu: true };
}
