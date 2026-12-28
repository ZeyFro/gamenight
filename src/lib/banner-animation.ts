import { createHmac, timingSafeEqual } from "node:crypto";
import { parseFetchableBannerUrl } from "@/lib/banner-source";
import { localMediaPathname } from "@/lib/media-url";
import { levelForXp } from "@/lib/xp";

/**
 * Une bannière animée ne s'anime qu'à partir du niveau 5 (décision de Maxime, 22/12/2026) ; avant, une image fixe servie par
 * `/api/profile-banner/[userId]`. OFF par défaut : éteint, l'adresse enregistrée est affichée comme avant et la route répond 404.
 * Le fichier et `User.bannerUrl` ne sont jamais modifiés : tout se joue à l'affichage.
 */
export const BANNER_ANIMATION_MIN_LEVEL = 5;
/** Discord lit l'image dès la réception du message : le lien n'a pas besoin de vivre plus longtemps. */
export const DISCORD_BANNER_LINK_TTL_MS = 10 * 60 * 1000;

export function isBannerAnimationLevelEnabled(): boolean {
  return process.env.BANNER_ANIMATION_LEVEL_ENABLED === "true";
}

// Clé tirée de AUTH_SECRET avec un préfixe de domaine par usage ; sans secret, ni version ni lien (échec fermé : dégradé).
function mac(domain: string, parts: string[], length: number): string | null {
  const key = process.env.AUTH_SECRET;
  if (!key || key.length < 16) return null;
  return createHmac("sha256", key).update(JSON.stringify([domain, ...parts])).digest("base64url").slice(0, length);
}

/**
 * Version opaque de la bannière d'un profil : change avec l'adresse enregistrée, sans rien en révéler. `null` si le serveur
 * refuserait de lire cette adresse. Le `v1` change si la fabrication de l'image fixe change (la version sert d'ETag).
 */
export function bannerVersion(userId: string, bannerUrl: string): string | null {
  const url = parseFetchableBannerUrl(bannerUrl);
  return url && mac("gamenight:banner-version:v1", [userId, url.href], 22);
}

/**
 * JPEG déposé dans NOTRE stockage par ce membre : l'extension y est posée par le serveur d'après la signature du fichier, donc
 * jamais animé. L'identifiant du stockage vient du jeton Blob : n'importe qui peut ouvrir un autre stockage Vercel et y nommer
 * un GIF « .jpg ». Dans le doute (jeton absent), l'image passe par la route.
 */
function isOwnStoredJpeg(url: URL, userId: string): boolean {
  const local = localMediaPathname(url.href);
  if (local !== null) return local.startsWith(`banners/${userId}/`) && local.endsWith(".jpg");
  const storeId = process.env.BLOB_READ_WRITE_TOKEN?.split("_")[3]?.toLowerCase();
  return Boolean(storeId) && url.hostname === `${storeId}.public.blob.vercel-storage.com`
    && url.pathname.startsWith(`/banners/${userId}/`) && url.pathname.endsWith(".jpg");
}

type BannerOwner = { userId: string; bannerUrl: string | null; xpLifetime: number };

/** `original` = l'adresse enregistrée peut être montrée ; `still` = version de l'image fixe ; `none` = dégradé habituel. */
function decide({ userId, bannerUrl, xpLifetime }: BannerOwner): { kind: "original"; url: string } | { kind: "still"; version: string } | { kind: "none" } {
  if (!bannerUrl) return { kind: "none" };
  if (!isBannerAnimationLevelEnabled() || levelForXp(xpLifetime) >= BANNER_ANIMATION_MIN_LEVEL) return { kind: "original", url: bannerUrl };
  const url = parseFetchableBannerUrl(bannerUrl);
  if (!url) return { kind: "none" }; // ancien hôte non autorisé : la route la refuserait, et l'original ne doit pas sortir
  if (isOwnStoredJpeg(url, userId)) return { kind: "original", url: bannerUrl };
  const version = bannerVersion(userId, bannerUrl);
  return version ? { kind: "still", version } : { kind: "none" };
}

/**
 * Adresse à donner à `BannerImage`, SEUL chemin pour afficher une bannière dans une page. À appeler dans un composant serveur :
 * sous le niveau 5, `User.bannerUrl` ne doit pas atteindre un composant client (ses props sont lisibles dans la page).
 */
export function bannerUrlForDisplay(owner: BannerOwner): string | null {
  const decision = decide(owner);
  if (decision.kind === "original") return decision.url;
  return decision.kind === "still" ? `/api/profile-banner/${owner.userId}?v=${decision.version}` : null;
}

/**
 * Image fixe de la bannière du membre connecté, pour « réduire les animations » en V6, quel que soit son niveau. `null` : hôte
 * que le serveur refuse de lire ; l'écran montre alors son repli, jamais l'original.
 */
export function stillBannerUrl({ userId, bannerUrl }: Pick<BannerOwner, "userId" | "bannerUrl">): string | null {
  const url = bannerUrl ? parseFetchableBannerUrl(bannerUrl) : null;
  if (!url || !bannerUrl) return null;
  if (isOwnStoredJpeg(url, userId)) return bannerUrl;
  const version = bannerVersion(userId, bannerUrl);
  return version && `/api/profile-banner/${userId}?v=${version}`;
}

const linkMac = (link: { userId: string; communityId: string; version: string; expiresAt: number }) =>
  mac("gamenight:banner-discord-link:v1", [link.userId, link.communityId, link.version, String(link.expiresAt)], 43);

/**
 * Adresse pour l'embed Discord, qui lit l'image sans session : même règle que le site, avec un lien signé et court, lié au profil,
 * au serveur et à la version de la bannière. `null` sans origine HTTPS (`AUTH_URL`) : Discord refuserait tout l'embed.
 */
export function bannerUrlForDiscord(owner: BannerOwner & { communityId: string }, now = Date.now()): string | null {
  const decision = decide(owner);
  if (decision.kind === "original") return decision.url;
  if (decision.kind === "none") return null;
  let origin: string;
  try {
    const base = new URL(process.env.AUTH_URL ?? "");
    if (base.protocol !== "https:") return null;
    origin = base.origin;
  } catch {
    return null;
  }
  const { version } = decision;
  const expiresAt = Math.floor((now + DISCORD_BANNER_LINK_TTL_MS) / 1000);
  const signature = linkMac({ userId: owner.userId, communityId: owner.communityId, version, expiresAt });
  if (!signature) return null;
  return `${origin}/api/profile-banner/${owner.userId}?${new URLSearchParams({ v: version, c: owner.communityId, e: String(expiresAt), s: signature })}`;
}

/** Serveur et version portés par un lien signé authentique et encore valable, sinon `null` (la raison n'est pas distinguée). */
export function verifyDiscordBannerLink(userId: string, params: URLSearchParams, now = Date.now()): { communityId: string; version: string } | null {
  const version = params.get("v") ?? "";
  const communityId = params.get("c") ?? "";
  const expiresAt = Number(params.get("e"));
  if (!Number.isSafeInteger(expiresAt) || expiresAt * 1000 <= now) return null;
  const expected = linkMac({ userId, communityId, version, expiresAt });
  if (!expected) return null;
  const wanted = Buffer.from(expected);
  const given = Buffer.from(params.get("s") ?? "");
  return wanted.length === given.length && timingSafeEqual(wanted, given) ? { communityId, version } : null;
}
