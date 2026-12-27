// Steam, Telegram, IGDB, DeepL, GamerPower, Epic, Riot, FACEIT, Hypixel, Vercel Blob, notifications push.
import { echapper, flocon, html, image, json, nombre, vide } from "./outils.mjs";

export const JEUX = [
  [730, "Counter-Strike 2"], [440, "Team Fortress 2"], [548430, "Deep Rock Galactic"], [892970, "Valheim"], [1426210, "It Takes Two"],
  [945360, "Among Us"], [105600, "Terraria"], [413150, "Stardew Valley"], [252950, "Rocket League"], [1966720, "Lethal Company"],
  [739630, "Phasmophobia"], [553850, "HELLDIVERS 2"], [1086940, "Baldur's Gate 3"], [620, "Portal 2"], [4000, "Garry's Mod"],
].map(([appid, name], i) => ({ appid, name, igdb: 1000 + i }));

/**
 * steam[identifiant] = { jeux: [{appid, name, playtime_forever, playtime_2weeks}], prive, enJeu: {appid, name}, succes: {appid: [noms]}, niveau }.
 * Sans réglage, chaque compte a une bibliothèque stable tirée de son identifiant.
 */
const initial = () => ({ steam: {}, telegram: [], push: [], fichiers: {} });
export let services = initial();
export const reinitialiserServices = () => { services = initial(); };

const compte = (id) => ({
  jeux: JEUX.filter((j) => nombre(`${id}/${j.appid}`, 3) > 0).map((j) => {
    const total = nombre(`${id}:${j.appid}`, 20000);
    return { appid: j.appid, name: j.name, playtime_forever: total, playtime_2weeks: nombre(`${j.appid}-${id}`, 2) ? Math.min(total, 600) : 0, rtime_last_played: Math.floor(Date.now() / 1000) - nombre(`${id}t${j.appid}`, 90 * 86400) };
  }),
  succes: {}, niveau: nombre(id, 90) + 1, ...services.steam[id],
});
const SUCCES = Array.from({ length: 10 }, (_, i) => ({ name: `SUCCES_${i + 1}`, displayName: `Succès ${i + 1}`, description: `Description du succès ${i + 1}` }));

function apiSteam(req) {
  const [, , methode] = req.chemin.split("/");
  const q = req.query, id = q.get("steamid") ?? "", appid = Number(q.get("appid") ?? q.get("gameid"));
  const c = compte(id);
  switch (methode) {
    case "GetOwnedGames": {
      if (c.prive) return json(200, { response: {} });
      const filtre = [...q].filter(([k]) => k.startsWith("appids_filter")).map(([, v]) => Number(v));
      const games = filtre.length ? c.jeux.filter((j) => filtre.includes(j.appid)) : c.jeux;
      return json(200, { response: { game_count: games.length, games } });
    }
    case "GetRecentlyPlayedGames": {
      const games = c.prive ? [] : c.jeux.filter((j) => j.playtime_2weeks > 0);
      return json(200, { response: { total_count: games.length, games } });
    }
    case "GetPlayerSummaries":
      return json(200, { response: { players: (q.get("steamids") ?? "").split(",").filter(Boolean).map((steamid) => {
        const { enJeu } = compte(steamid);
        return { steamid, personaname: `Steam ${steamid.slice(-2)}`, communityvisibilitystate: 3, personastate: 1, ...(enJeu ? { gameid: String(enJeu.appid), gameextrainfo: enJeu.name } : {}) };
      }) } });
    case "GetPlayerAchievements":
      if (c.prive) return json(403, { playerstats: { error: "Profile is not public", success: false } });
      return json(200, { playerstats: { steamID: id, success: true, achievements: SUCCES.map((s, i) => {
        const reglage = c.succes[appid];
        const achieved = reglage ? reglage.includes(s.name) : nombre(`${id}${appid}${i}`, 2) === 1;
        return { apiname: s.name, achieved: achieved ? 1 : 0, unlocktime: achieved ? 1767225600 : 0 };
      }) } });
    case "GetSchemaForGame": return json(200, { game: { gameName: JEUX.find((j) => j.appid === appid)?.name ?? "Jeu", availableGameStats: { achievements: SUCCES } } });
    case "GetGlobalAchievementPercentagesForApp": return json(200, { achievementpercentages: { achievements: SUCCES.map((s, i) => ({ name: s.name, percent: 90 - i * 9 })) } });
    case "GetSteamLevel": return json(200, { response: { player_level: c.niveau } });
    case "GetNewsForApp": return json(200, { appnews: { appid, newsitems: [1, 2, 3].map((n) => ({ gid: `${appid}${n}`, title: `Actualité ${n} du jeu ${appid}`, url: `https://store.steampowered.com/news/app/${appid}/view/${n}`, feedlabel: "Annonces", date: Math.floor(Date.now() / 1000) - n * 86400 })) } });
    default: return { ...json(404, {}), inconnu: true };
  }
}

function boutiqueSteam(req) {
  if (req.chemin.startsWith("/api/appdetails")) {
    return json(200, Object.fromEntries((req.query.get("appids") ?? "").split(",").map((appid) => {
      const jeu = JEUX.find((j) => j.appid === Number(appid));
      const gratuit = nombre(appid, 4) === 0, prix = 499 + nombre(`p${appid}`, 40) * 100, remise = nombre(`r${appid}`, 3) === 0 ? 50 : 0;
      const euros = (c) => `${(c / 100).toFixed(2).replace(".", ",")}€`;
      return [appid, jeu ? { success: true, data: { type: "game", name: jeu.name, steam_appid: jeu.appid, is_free: gratuit, categories: [{ id: 1, description: "Multijoueur" }, { id: 9, description: "Coopération" }], ...(gratuit ? {} : { price_overview: { currency: "EUR", initial: prix, final: prix * (1 - remise / 100), discount_percent: remise, initial_formatted: remise ? euros(prix) : "", final_formatted: euros(prix * (1 - remise / 100)) } }) } } : { success: false }];
    })));
  }
  return html(`<h1>Faux magasin Steam</h1><p>${echapper(req.chemin)}</p>`);
}

/** Connexion Steam (OpenID 2.0) : page qui demande le compte, puis assertion que check_authentication accepte une fois. */
const assertions = new Set();
function communauteSteam(req) {
  if (req.chemin !== "/openid/login") return html(`<h1>Fausse communauté Steam</h1><p>${echapper(req.chemin)}</p>`);
  if (req.methode === "POST") {
    const valide = assertions.delete(req.corps?.["openid.response_nonce"]);
    return { statut: 200, corps: `ns:http://specs.openid.net/auth/2.0\nis_valid:${valide}\n`, entetes: { "content-type": "text/plain" } };
  }
  const q = req.query, compteChoisi = q.get("compte"), retour = q.get("openid.return_to");
  if (!retour) return html("openid.return_to manquant", 400);
  if (!compteChoisi) {
    const lien = (id) => { const u = new URLSearchParams(q); u.set("compte", id); return `/openid/login?${u}`; };
    return html(`<h1>Faux Steam</h1><ul>${Array.from({ length: 20 }, (_, i) => `765611900000000${String(i + 1).padStart(2, "0")}`).map((id) => `<li><a href="${echapper(lien(id))}">${id}</a></li>`).join("")}</ul>`);
  }
  const nonce = `${new Date().toISOString().slice(0, 19)}Z${flocon()}`, identite = `https://steamcommunity.com/openid/id/${compteChoisi}`;
  assertions.add(nonce);
  const url = new URL(retour);
  for (const [k, v] of Object.entries({ ns: "http://specs.openid.net/auth/2.0", mode: "id_res", op_endpoint: "https://steamcommunity.com/openid/login", claimed_id: identite, identity: identite, return_to: retour, response_nonce: nonce, assoc_handle: "recette", signed: "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle", sig: "cmVjZXR0ZQ==" })) url.searchParams.set(`openid.${k}`, v);
  return { statut: 302, entetes: { location: url.href } };
}

function telegram(req) {
  const methode = req.chemin.split("/")[2]?.toLowerCase();
  if (!/^\/bot[^/]+\//.test(req.chemin)) return json(404, { ok: false, error_code: 404, description: "Not Found" });
  if (methode === "sendmessage" || methode === "editmessagetext") {
    const c = { ...Object.fromEntries(req.query), ...req.corps };
    if (!c.chat_id || !c.text) return json(400, { ok: false, error_code: 400, description: "Bad Request: message text is empty" });
    if (c.text.length > 4096) return json(400, { ok: false, error_code: 400, description: "Bad Request: message is too long" });
    const message = { message_id: services.telegram.length + 1, date: Math.floor(Date.now() / 1000), chat: { id: c.chat_id }, text: c.text };
    services.telegram.push(message);
    return json(200, { ok: true, result: message });
  }
  if (methode === "getme") return json(200, { ok: true, result: { id: 1, is_bot: true, username: "gamenight_recette_bot" } });
  if (methode === "getupdates") return json(200, { ok: true, result: [] });
  return json(200, { ok: true, result: true });
}

function igdb(req) {
  const demande = String(req.brut);
  const fiche = (j) => ({
    id: j.igdb, name: j.name, summary: `Summary of ${j.name}.`, total_rating: 70 + (j.igdb % 25), cover: { image_id: `co${j.igdb}` }, screenshots: [{ image_id: `sc${j.igdb}a` }, { image_id: `sc${j.igdb}b` }], videos: [],
    platforms: [{ name: "PC (Microsoft Windows)" }], genres: [{ name: "Shooter" }], themes: [{ name: "Action" }], first_release_date: 1500000000,
    involved_companies: [{ company: { name: "Studio de recette" }, developer: true, publisher: true }], multiplayer_modes: [{ campaigncoop: true, onlinecoop: true, onlinecoopmax: 4, onlinemax: 8 }],
  });
  if (req.chemin === "/v4/external_games") {
    const uid = /uid = "(\d+)"/.exec(demande)?.[1];
    return json(200, JEUX.filter((j) => j.appid === Number(uid)).map((j) => ({ id: j.appid, game: j.igdb })));
  }
  if (req.chemin !== "/v4/games") return { ...json(404, []), inconnu: true };
  const id = /where id = (\d+)/.exec(demande)?.[1], recherche = /search "([^"]*)"/.exec(demande)?.[1]?.toLowerCase();
  return json(200, JEUX.filter((j) => (id ? j.igdb === Number(id) : recherche !== undefined && j.name.toLowerCase().includes(recherche))).slice(0, 8).map(fiche));
}

function gamerpower(req) {
  if (req.chemin === "/api/giveaways") {
    const epic = req.query.get("platform") === "epic-games-store";
    return json(200, [{ id: epic ? 9002 : 9001, title: epic ? "Jeu offert Epic (recette)" : "Jeu offert Steam (recette)", description: "Offre de recette", instructions: "Clique sur le bouton", type: "Game", status: "Active", worth: "$9.99", platforms: epic ? "PC, Epic Games Store" : "PC, Steam", open_giveaway_url: `https://www.gamerpower.com/open/${epic ? "epic" : "steam"}-recette` }]);
  }
  if (req.chemin === "/open/steam-recette") return { statut: 302, entetes: { location: "https://store.steampowered.com/app/620/" } };
  if (req.chemin === "/open/epic-recette") return { statut: 302, entetes: { location: "https://store.epicgames.com/fr/p/jeu-de-recette" } };
  return html("<h1>Faux GamerPower</h1>");
}

/** Stockage de fichiers de Vercel : mêmes réponses que le client @vercel/blob attend, contenu gardé en mémoire. */
function blob(req) {
  const api = req.hote === "vercel.com" || req.hote === "blob.vercel-storage.com";
  const infos = (nom, f) => ({ url: f.url, downloadUrl: `${f.url}?download=1`, pathname: nom, size: f.octets.length, contentType: f.type, contentDisposition: `inline; filename="${nom.split("/").at(-1)}"`, cacheControl: "public, max-age=31536000", uploadedAt: f.date, etag: f.etag });
  const nomDe = (url) => (URL.canParse(url) ? decodeURIComponent(new URL(url).pathname).replace(/^\/+/, "") : url);
  if (!api) {
    const f = services.fichiers[nomDe(`https://x${req.chemin}`)];
    return f ? { statut: 200, corps: f.octets, entetes: { "content-type": f.type, etag: f.etag, "last-modified": new Date(f.date).toUTCString(), "cache-control": "public, max-age=31536000", "content-disposition": "inline" } } : json(404, { error: { code: "not_found", message: "The requested blob does not exist" } });
  }
  const chemin = req.chemin.replace(/^\/api\/blob/, "").replace(/\/$/, "");
  if (req.methode === "PUT") {
    let nom = req.query.get("pathname") ?? nomDe(`https://x${chemin}`);
    if (req.entetes["x-add-random-suffix"] === "1") nom = nom.replace(/(\.[^./]+)?$/, (ext) => `-${flocon()}${ext}`);
    else if (services.fichiers[nom] && req.entetes["x-allow-overwrite"] !== "1") return json(400, { error: { code: "bad_request", message: "This blob already exists, use `allowOverwrite: true`" } });
    const acces = req.entetes["x-vercel-blob-access"] === "private" ? "private" : "public";
    services.fichiers[nom] = { octets: req.brut, type: req.entetes["x-content-type"] ?? "application/octet-stream", url: `https://recette.${acces}.blob.vercel-storage.com/${nom}`, date: new Date().toISOString(), etag: `"${flocon()}"` };
    return json(200, infos(nom, services.fichiers[nom]));
  }
  if (req.methode === "POST" && chemin === "/delete") {
    for (const url of req.corps?.urls ?? []) delete services.fichiers[nomDe(url)];
    return json(200, null);
  }
  if (req.methode === "GET" && req.query.get("url")) {
    const nom = nomDe(req.query.get("url")), f = services.fichiers[nom];
    return f ? json(200, infos(nom, f)) : json(404, { error: { code: "not_found", message: "The requested blob does not exist" } });
  }
  if (req.methode === "GET") return json(200, { blobs: Object.entries(services.fichiers).filter(([n]) => n.startsWith(req.query.get("prefix") ?? "")).map(([n, f]) => infos(n, f)), hasMore: false });
  return { ...json(404, { error: { code: "not_found", message: "inconnu" } }), inconnu: true };
}

const riot = (req) => {
  const dernier = decodeURIComponent(req.chemin.split("/").at(-1));
  if (req.chemin.includes("/accounts/by-riot-id/")) return json(200, { puuid: `puuid-${dernier}`, gameName: dernier, tagLine: "EUW" });
  if (req.chemin.includes("/summoners/by-puuid/")) return json(200, { id: `invocateur-${dernier}`, puuid: dernier });
  if (req.chemin.includes("/lol/league/")) return json(200, [{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "II", leaguePoints: 42 }]);
  if (req.chemin.includes("/tft/league/")) return json(200, [{ queueType: "RANKED_TFT", tier: "SILVER", rank: "I", leaguePoints: 12 }]);
  return { ...json(404, {}), inconnu: true };
};
const push = (req) => {
  services.push.push({ hote: req.hote, chemin: req.chemin, date: new Date().toISOString(), octets: req.brut.length });
  return vide(201);
};

export const HOTES = {
  "api.steampowered.com": apiSteam,
  "store.steampowered.com": boutiqueSteam,
  "steamcommunity.com": communauteSteam,
  "cdn.akamai.steamstatic.com": (req) => image(req.chemin),
  "shared.akamai.steamstatic.com": (req) => image(req.chemin),
  "api.telegram.org": telegram,
  "id.twitch.tv": () => json(200, { access_token: "recette-jeton-igdb", expires_in: 5000000, token_type: "bearer" }),
  "api.igdb.com": igdb,
  "images.igdb.com": (req) => image(req.chemin),
  "api-free.deepl.com": (req) => json(200, { translations: [{ detected_source_language: "EN", text: `[FR] ${req.corps?.text ?? ""}` }] }),
  "www.gamerpower.com": gamerpower,
  "gamerpower.com": gamerpower,
  "store.epicgames.com": () => html("<h1>Faux magasin Epic</h1>"),
  "europe.api.riotgames.com": riot,
  "euw1.api.riotgames.com": riot,
  "open.faceit.com": (req) => json(200, { player_id: `faceit-${req.query.get("nickname")}`, nickname: req.query.get("nickname"), games: { cs2: { skill_level: 7, faceit_elo: 1500 } } }),
  "api.minecraftservices.com": (req) => json(200, { id: "0123456789abcdef0123456789abcdef", name: req.chemin.split("/").at(-1) }),
  "api.hypixel.net": () => json(200, { success: true, player: { newPackageRank: "VIP" } }),
  "vercel.com": blob,
  "blob.vercel-storage.com": blob,
  "recette.public.blob.vercel-storage.com": blob,
  "recette.private.blob.vercel-storage.com": blob,
  "fcm.googleapis.com": push,
  "updates.push.services.mozilla.com": push,
  "web.push.apple.com": push,
};
