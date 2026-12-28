// Garde du serveur maison contre les robots et les rafales, avant Next (docs/PROTECTION_ATTAQUES.md). Cloudflare arrête les
// grosses attaques ; ceci évite qu'un seul visiteur ou une vague qui passe quand même n'épuise le processeur ou la mémoire.
// Compteurs propres à chaque processus, sans base ni disque. Une demande sans CF-Connecting-IP vient du serveur lui-même
// (tâches, sonde) : le port n'est jamais publié, et Cloudflare pose toujours cet en-tête sur ce qui arrive par le tunnel.
import { isIPv6 } from "node:net";

export const WINDOW_MS = 10_000;
/** Une page avec ses fichiers et ses préchargements reste loin en dessous. */
export const MAX_PER_VISITOR = 300;
/** Au-delà, répondre « occupé » tout de suite vaut mieux que faire attendre tout le monde. */
export const MAX_ACTIVE = 250;

// Adresses que seuls les robots d'attaque demandent : aucune n'existe ici, inutile de dessiner une page pour elles.
const SCANNER = /(^\/+(wp-|wordpress|phpmyadmin|cgi-bin|\.(?!well-known(\/|$))))|\.(php\d?|aspx?|jsp|cgi|env|sql|bak)(\/|$)/i;
// Discord exige une réponse en 3 secondes et parle au nom de tout le monde depuis peu d'adresses ; la signature est vérifiée après.
const NEVER_LIMITED = new Set(["/api/discord/interactions", "/api/health"]);

/** Un abonné IPv6 dispose d'un réseau /64 entier : il compte pour un seul visiteur. */
export function visitorKey(ip) {
  if (!isIPv6(ip) || ip.includes(".")) return ip;
  const [head, tail] = ip.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const all = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return all.slice(0, 4).map((part) => part.replace(/^0+(?=.)/, "")).join(":");
}

function refuse(res, status, text, retryAfter) {
  res.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "x-gn-app": "1",
    connection: "close",
    ...(retryAfter ? { "retry-after": String(retryAfter) } : {}),
  });
  res.end(text);
}

/** Enveloppe le gestionnaire de Next. `now` est injectable pour les tests. */
export function guardTraffic(handler, { maxPerVisitor = MAX_PER_VISITOR, maxActive = MAX_ACTIVE, now = Date.now, log = console.warn } = {}) {
  let windowStart = now();
  let counts = new Map();
  let refused = 0;
  let active = 0;
  return (req, res) => {
    const ip = req.headers["cf-connecting-ip"];
    const path = (req.url ?? "/").split("?", 1)[0];
    if (typeof ip !== "string" || NEVER_LIMITED.has(path)) return handler(req, res);
    const time = now();
    if (time - windowStart >= WINDOW_MS) {
      // Un résumé par fenêtre, sans adresse : une attaque ne doit pas non plus remplir les journaux.
      if (refused > 0) log(`[gamenight] garde : ${refused} demande(s) refusée(s) en 10 s`);
      windowStart = time;
      counts = new Map();
      refused = 0;
    }
    if (SCANNER.test(path)) {
      refused += 1;
      return refuse(res, 404, "Introuvable");
    }
    const key = visitorKey(ip);
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    if (count > maxPerVisitor) {
      refused += 1;
      return refuse(res, 429, "Trop de demandes, réessaie dans quelques secondes.", 10);
    }
    if (active >= maxActive) {
      refused += 1;
      return refuse(res, 503, "GameNight est très occupé, réessaie dans quelques secondes.", 5);
    }
    active += 1;
    res.once("close", () => { active -= 1; });
    return handler(req, res);
  };
}
