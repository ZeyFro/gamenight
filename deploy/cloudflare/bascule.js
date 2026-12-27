// Bascule automatique vers Vercel en lecture seule (H03), à coller dans un Worker Cloudflare placé sur la route
// TON_DOMAINE/* (docs/BASCULE_CLOUDFLARE.md). Sans dépendance.
//
// Chaque demande essaie d'abord le serveur maison : le retour est donc automatique. S'il ne répond pas, les lectures
// et les commandes Discord partent vers Vercel, seulement s'il annonce READ_ONLY_MODE=true ; tout le reste reçoit
// « en pause » sans atteindre Vercel. Les lectures exigent en plus une copie récente de la base du serveur
// (deploy/copie-secours.sh) : sans elle, un compte supprimé ou exclu y serait encore (#1151). Jamais deux bases qui écrivent.
//
// L'application signe ses réponses (next.config.ts) : « x-gn-app » partout, « x-gn-lecture-seule » en pause.
//
// Réglages (variables du Worker) :
//   BASCULE_ENABLED=true     sinon le Worker laisse tout passer au serveur maison (éteint par défaut)
//   SECOURS_URL              adresse Vercel, par exemple https://gamenight.vercel.app
//   PRINCIPAL_URL            essai local seulement ; vide sur Cloudflare (le serveur est l'origine du domaine)
//   HEALTH_CHECK_SECRET      (variable chiffrée) le même que sur Vercel : sans lui, aucune page du secours n'est montrée
//   AGE_MAX_COPIE_HEURES (48) âge au-delà duquel le secours n'est plus montré
//   DELAI_PAGE_MS (8000), DELAI_DISCORD_MS (2000), PAUSE_SECONDES (20)

const MESSAGE = "GameNight est en pause, retour bientôt.";
const INTERACTIONS = "/api/discord/interactions";
// Codes d'une passerelle qui n'a pas pu joindre l'application. 500 et 503 viennent de l'application : ils passent.
const INJOIGNABLE = new Set([502, 504, 520, 521, 522, 523, 524, 525, 526, 527, 530]);
// Jamais servis par le secours : la surveillance doit voir la panne, les tâches ne tournent que sur le serveur.
const SANS_SECOURS = /^\/api\/(health|cron|backfill)(\/|$)/;

// Mémoire propre à chaque instance du Worker : après deux échecs de suite (ou cinq attentes trop longues : une page
// lente n'est pas une panne), on cesse d'attendre le serveur maison pendant PAUSE_SECONDES, puis on le réessaie.
let echecs = 0;
let lenteurs = 0;
let ecarteJusqua = 0;
let secoursVerifieJusqua = 0;
let copieVerifieeJusqua = 0;

const nombre = (valeur, defaut) => (Number(valeur) > 0 ? Number(valeur) : defaut);

function cible(request, base) {
  const url = new URL(request.url);
  if (!base) return url;
  // Jamais « new URL(chemin, base) » : un chemin « //autre-site/x » changerait l'hôte appelé.
  const vers = new URL(base);
  vers.pathname = url.pathname;
  vers.search = url.search;
  return vers;
}

async function envoyer(url, request, { corps = request.body, delai } = {}) {
  const sansCorps = request.method === "GET" || request.method === "HEAD";
  const entetes = new Headers(request.headers);
  entetes.delete("host");
  // Le délai porte sur le début de la réponse seulement : un long téléchargement n'est pas coupé.
  const arret = new AbortController();
  const minuteur = delai ? setTimeout(() => arret.abort(), delai) : undefined;
  try {
    return await fetch(url, {
      method: request.method,
      headers: entetes,
      body: sansCorps ? undefined : corps,
      redirect: "manual",
      signal: arret.signal,
      duplex: "half", // exigé par Node (essais) pour un corps en flux ; ignoré par Cloudflare
    });
  } finally {
    clearTimeout(minuteur);
  }
}

/** Réponse du serveur maison ; `null` s'il est injoignable, `"lent"` s'il n'a pas répondu à temps. */
async function principal(url, request, options) {
  try {
    const reponse = await envoyer(url, request, options);
    // Un 502 signé vient de l'application elle-même (un service voisin en panne) : il passe.
    return INJOIGNABLE.has(reponse.status) && !reponse.headers.has("x-gn-app") ? null : reponse;
  } catch (erreur) {
    console.warn("bascule : serveur maison injoignable", erreur?.name);
    return erreur?.name === "AbortError" ? "lent" : null;
  }
}

/** Le secours annonce-t-il la lecture seule ? Sans cette annonce, rien ne lui est envoyé. */
async function secoursEnLectureSeule(base) {
  if (Date.now() < secoursVerifieJusqua) return true;
  const url = new URL("/favicon.ico", base);
  const reponse = await envoyer(url, new Request(url, { method: "HEAD" }), { delai: 5000 });
  if (!reponse.headers.has("x-gn-lecture-seule")) {
    console.error("bascule : le secours n'est pas en lecture seule (READ_ONLY_MODE), rien ne lui est envoyé");
    return false;
  }
  secoursVerifieJusqua = Date.now() + 60_000;
  return true;
}

/** La base du secours est-elle une copie récente de celle du serveur ? Sans preuve, aucune page n'en est montrée. */
async function copieRecente(base, env) {
  if (Date.now() < copieVerifieeJusqua) return true;
  const url = new URL("/api/secours/copie", base);
  const demande = new Request(url, { headers: { authorization: `Bearer ${env.HEALTH_CHECK_SECRET ?? ""}` } });
  const reponse = await envoyer(url, demande, { delai: 10000 });
  const faite = reponse.ok ? Date.parse((await reponse.json()).copie) : NaN;
  if (!(Date.now() - faite < nombre(env.AGE_MAX_COPIE_HEURES, 48) * 3_600_000)) {
    console.error("bascule : la copie du secours manque ou est trop ancienne, aucune page n'en est montrée (deploy/copie-secours.sh)");
    return false;
  }
  copieVerifieeJusqua = Date.now() + 60_000;
  return true;
}

function pause(request) {
  const html = (request.headers.get("accept") ?? "").includes("text/html");
  // Une simple lecture n'a rien à « perdre » : on n'avertit qu'après un envoi.
  const perdu = request.method === "GET" || request.method === "HEAD" ? "" : "Ta dernière action n'a peut-être pas été enregistrée : vérifie avant de recommencer.";
  const corps = html
    ? `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>GameNight</title><p>${MESSAGE}</p>${perdu && `<p>${perdu}</p>`}`
    : [MESSAGE, perdu].filter(Boolean).join(" ");
  return new Response(corps, {
    status: 503,
    headers: { // « text/plain » sans rien après : Next n'affiche le texte reçu par une action que sous cette forme exacte.
      "content-type": html ? "text/html; charset=utf-8" : "text/plain", "cache-control": "no-store", "retry-after": "60", "x-gn-secours": "pause" },
  });
}

async function secours(request, env, corps) {
  const url = cible(request, env.SECOURS_URL);
  try {
    if (!(await secoursEnLectureSeule(env.SECOURS_URL))) return pause(request);
    // Une commande Discord ne montre rien (le secours répond « en pause ») : pas d'attente de plus dans ses 3 secondes.
    const lecture = request.method === "GET" || request.method === "HEAD";
    if (lecture && !(await copieRecente(env.SECOURS_URL, env))) return pause(request);
    const reponse = await envoyer(url, request, { corps, delai: 15000 });
    const entetes = new Headers(reponse.headers);
    // Une redirection vers l'adresse de Vercel doit rester sur le domaine public.
    const suite = entetes.get("location");
    const publique = new URL(request.url).origin;
    if (suite?.startsWith(url.origin)) entetes.set("location", publique + suite.slice(url.origin.length));
    entetes.set("x-gn-secours", "vercel");
    return new Response(reponse.body, { status: reponse.status, statusText: reponse.statusText, headers: entetes });
  } catch (erreur) {
    console.warn("bascule : secours injoignable", erreur?.name);
    return pause(request);
  }
}

async function traiter(request, env) {
  const origine = cible(request, env.PRINCIPAL_URL);
  if (env.BASCULE_ENABLED !== "true" || !env.SECOURS_URL) return env.PRINCIPAL_URL ? envoyer(origine, request) : fetch(request);

  const chemin = new URL(request.url).pathname;
  if (SANS_SECOURS.test(chemin)) return env.PRINCIPAL_URL ? envoyer(origine, request) : fetch(request);

  const lecture = request.method === "GET" || request.method === "HEAD";
  const discord = request.method === "POST" && chemin === INTERACTIONS;
  // Lu une fois : une commande Discord peut devoir être renvoyée au secours.
  const corps = discord ? await request.arrayBuffer() : request.body;
  const ecriture = !lecture && !discord;

  // Une écriture essaie toujours le serveur maison, et sans délai : la couper ferait croire qu'elle n'a pas eu lieu.
  if (ecriture || Date.now() >= ecarteJusqua) {
    const delai = lecture ? nombre(env.DELAI_PAGE_MS, 8000) : discord ? nombre(env.DELAI_DISCORD_MS, 2000) : undefined;
    const reponse = await principal(origine, request, { corps, delai });
    if (reponse && reponse !== "lent") {
      echecs = 0;
      lenteurs = 0;
      ecarteJusqua = 0;
      // Page servie par le secours pendant la panne : ses fichiers n'existent que sur Vercel.
      if (lecture && reponse.status === 404 && chemin.startsWith("/_next/static/")) return secours(request, env);
      return reponse;
    }
    if (reponse === "lent") lenteurs += 1;
    else echecs += 1;
    if (echecs >= 2 || lenteurs >= 5) ecarteJusqua = Date.now() + nombre(env.PAUSE_SECONDES, 20) * 1000;
  }
  return ecriture ? pause(request) : secours(request, env, corps);
}

const bascule = { fetch: traiter };
export default bascule;
