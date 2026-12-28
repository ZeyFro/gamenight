import { createHash } from "node:crypto";
import { toStillBanner, type StillBanner } from "@/lib/banner-still";
import { findBannerUrlProblem } from "@/lib/banner-url";
import { get } from "@/lib/media-store";
import { localMediaPathname } from "@/lib/media-url";

/**
 * Lecture côté serveur d'une bannière chez son hébergeur, puis image fixe (`banner-still.ts`). L'appelant contrôle TOUJOURS
 * l'accès au profil avant : ce module ne connaît ni visiteur ni profil, et son cache ne vaut pas autorisation.
 */
export const BANNER_SOURCE_MAX_BYTES = 5 * 1024 * 1024;
export const BANNER_SOURCE_TIMEOUT_MS = 5_000;
export const BANNER_SOURCE_MAX_REDIRECTS = 3;

/** Code court, sans adresse ni donnée personnelle : seul ce code va dans les journaux. */
export class BannerSourceError extends Error {
  constructor(readonly code: "FORBIDDEN_URL" | "TOO_MANY_REDIRECTS" | "HTTP" | "TOO_BIG" | "TIMEOUT" | "NETWORK") {
    super(code);
    this.name = "BannerSourceError";
  }
}

/** Adresse que le serveur accepte d'appeler : HTTPS, hôte autorisé, port par défaut, sans identifiants. `null` sinon. */
export function parseFetchableBannerUrl(raw: string, base?: URL): URL | null {
  let url: URL;
  try {
    url = new URL(raw.trim(), base);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
  return findBannerUrlProblem(url.href) === null ? url : null;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
// Aucun cookie, aucun en-tête du visiteur : seulement ceci.
const REQUEST_HEADERS = { Accept: "image/gif, image/webp, image/png, image/jpeg", "User-Agent": "banner-fetcher/1.0" };

async function download(raw: string, signal: AbortSignal): Promise<Uint8Array> {
  let url = parseFetchableBannerUrl(raw);
  for (let hop = 0; ; hop += 1) {
    if (!url) throw new BannerSourceError("FORBIDDEN_URL");
    const local = localMediaPathname(url.href);
    if (local !== null) { // gardée sur ce serveur : lue sur le disque, sans repasser par internet
      const file = await get(local, { access: "public" });
      if (!file) throw new BannerSourceError("HTTP");
      return readLimited(file.stream, signal);
    }
    const response = await fetch(url, { redirect: "manual", cache: "no-store", credentials: "omit", headers: REQUEST_HEADERS, signal });
    if (REDIRECT_STATUSES.has(response.status)) {
      void response.body?.cancel().catch(() => undefined);
      if (hop >= BANNER_SOURCE_MAX_REDIRECTS) throw new BannerSourceError("TOO_MANY_REDIRECTS");
      const location = response.headers.get("location");
      url = location ? parseFetchableBannerUrl(location, url) : null;
      continue;
    }
    if (response.status !== 200 || !response.body) {
      void response.body?.cancel().catch(() => undefined);
      throw new BannerSourceError("HTTP");
    }
    return readLimited(response.body, signal);
  }
}

/** Le plafond porte sur les octets réellement lus (décompressés), quoi qu'annonce `Content-Length`. */
async function readLimited(body: ReadableStream<Uint8Array>, signal: AbortSignal): Promise<Uint8Array> {
  const reader = body.getReader();
  const onAbort = () => void reader.cancel().catch(() => undefined);
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted(); // une lecture annulée se termine comme une fin de fichier
      if (done) break;
      total += value.byteLength;
      if (total > BANNER_SOURCE_MAX_BYTES) {
        onAbort();
        throw new BannerSourceError("TOO_BIG");
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes;
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

// Cache des images fixes, en mémoire et propre à chaque instance (comme `rate-limit.ts`) : borné en octets, les moins utilisées
// partent d'abord. Pas de `unstable_cache` : 2 Mo au plus par entrée, et l'image survivrait à la bannière dans un stockage partagé.
export const BANNER_CACHE_MAX_BYTES = 24 * 1024 * 1024;
const cache = new Map<string, StillBanner>();
const pending = new Map<string, Promise<StillBanner>>();
let cachedBytes = 0;

export function clearStillBannerCache(): void {
  cache.clear();
  pending.clear();
  cachedBytes = 0;
}

function remember(key: string, still: StillBanner): void {
  cache.set(key, still);
  cachedBytes += still.bytes.byteLength;
  for (const [oldKey, old] of cache) {
    if (cachedBytes <= BANNER_CACHE_MAX_BYTES) break;
    cache.delete(oldKey);
    cachedBytes -= old.bytes.byteLength;
  }
}

/** Image fixe de la bannière. Lève `BannerSourceError` ou `BannerStillError` ; un échec n'est jamais mémorisé. */
export async function loadStillBanner(bannerUrl: string): Promise<StillBanner> {
  const key = createHash("sha256").update(bannerUrl).digest("base64url");
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit); // la plus récemment utilisée
    return hit;
  }
  const running = pending.get(key);
  if (running) return running;
  const load = (async () => {
    // Un seul délai pour tout : redirections et lecture du corps comprises.
    const signal = AbortSignal.timeout(BANNER_SOURCE_TIMEOUT_MS);
    let bytes: Uint8Array;
    try {
      bytes = await download(bannerUrl, signal);
    } catch (error) {
      if (error instanceof BannerSourceError) throw error;
      throw new BannerSourceError(signal.aborted ? "TIMEOUT" : "NETWORK");
    }
    const still = toStillBanner(bytes);
    remember(key, still);
    return still;
  })();
  pending.set(key, load);
  try {
    return await load;
  } finally {
    pending.delete(key);
  }
}
