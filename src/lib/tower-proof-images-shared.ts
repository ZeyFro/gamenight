import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { detectSessionGalleryMime } from "@/lib/session-gallery";
import { TOWER_PROOF_IMAGE_MAX_COUNT, TOWER_PROOF_TEXT_MAX_LENGTH } from "@/lib/tower-proof-limits";

/**
 * Preuve de défi Tower déposée depuis le site : jusqu'à 3 images, par l'auteur seul. Stockage : le Blob PRIVÉ de la galerie
 * (`SESSION_MEDIA_BLOB_TOKEN`, déjà en place), préfixe `tower-proofs/`. Les images sont listées dans `TowerChallengeAttempt.proofImages`.
 * Formats : images seulement (le type est lu dans les premiers octets du fichier, jamais dans l'extension ni dans le MIME déclaré) ;
 * la vidéo de la galerie est refusée ici.
 */
export { TOWER_PROOF_IMAGE_MAX_COUNT, TOWER_PROOF_TEXT_MAX_LENGTH };
export const TOWER_PROOF_IMAGE_MAX_BYTES = 3 * 1024 * 1024;
/**
 * Une preuve déposée depuis le site n'a pas de message Discord source, mais la contrainte de base `TowerChallengeAttempt_proof_check`
 * (migrations immuables, jamais assouplie ici) exige un salon ET un message dès qu'une preuve existe : le site écrit ce MARQUEUR dans
 * `proofChannelId` et `proofMessageId`. Il n'est jamais un identifiant Discord valide (16 à 20 chiffres) : aucun lien n'en est construit.
 */
export const TOWER_SITE_PROOF_MARKER = "0";
export const isTowerSiteProof = (proofMessageId: string | null | undefined) => proofMessageId === TOWER_SITE_PROOF_MARKER;
const IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export type TowerProofImageMime = (typeof IMAGE_MIMES)[number];
export type TowerProofImage = { path: string; mime: TowerProofImageMime; size: number };

const imageSchema = z.object({ path: z.string().min(1).max(300), mime: z.enum(IMAGE_MIMES), size: z.number().int().positive() });

/** Lecture défensive de la colonne JSON : une valeur inattendue vaut « aucune image », jamais une erreur. */
export function parseTowerProofImages(value: unknown): TowerProofImage[] {
  const parsed = z.array(imageSchema).safeParse(value);
  return parsed.success ? parsed.data.slice(0, TOWER_PROOF_IMAGE_MAX_COUNT) : [];
}

export type TowerProofImageCheck =
  | { ok: true; mime: TowerProofImageMime }
  | { ok: false; reason: "EMPTY" | "TOO_BIG" | "NOT_IMAGE" };

/** Taille et type RÉEL (octets d'en-tête) d'un fichier envoyé. */
export function checkTowerProofImage(head: Uint8Array, size: number): TowerProofImageCheck {
  if (!Number.isFinite(size) || size <= 0) return { ok: false, reason: "EMPTY" };
  if (size > TOWER_PROOF_IMAGE_MAX_BYTES) return { ok: false, reason: "TOO_BIG" };
  const mime = detectSessionGalleryMime(head, size);
  if (!mime || mime === "video/mp4") return { ok: false, reason: "NOT_IMAGE" };
  return { ok: true, mime };
}

export const TOWER_PROOF_IMAGE_MESSAGES = {
  EMPTY: "Le fichier est vide.",
  TOO_BIG: "Image trop lourde : 3 Mo maximum.",
  NOT_IMAGE: "Seules les images (JPEG, PNG, WebP, GIF) sont acceptées.",
  FULL: "3 images au maximum : retire-en une avant d’en ajouter.",
  UNAVAILABLE: "Ce défi n’est pas le tien ou n’est plus disponible.",
  CLOSED: "La preuve de ce défi ne peut plus être modifiée.",
  STORAGE: "Le stockage des images n’est pas disponible pour le moment.",
  FAILED: "L’image n’a pas pu être enregistrée. Réessaie.",
} as const;

// Signature des liens d'images affichés par Discord (le Blob est privé : l'aperçu passe par une route de l'app). Clé tirée de
// AUTH_SECRET avec un préfixe de domaine ; sans secret, aucun lien n'existe (échec fermé).
const DOMAIN = "gamenight:tower-proof-image:v1";
const secret = () => (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16 ? process.env.AUTH_SECRET : null);
const macOf = (communityId: string, attemptId: string, index: number, key: string) => createHmac("sha256", key).update(`${DOMAIN}:${communityId}:${attemptId}:${index}`).digest("base64url").slice(0, 32);

export function towerProofImageSignature(communityId: string, attemptId: string, index: number): string | null {
  const key = secret();
  return key ? macOf(communityId, attemptId, index, key) : null;
}

export function verifyTowerProofImageSignature(communityId: string, attemptId: string, index: number, signature: string | null): boolean {
  const key = secret();
  if (!key || !signature) return false;
  const expected = Buffer.from(macOf(communityId, attemptId, index, key));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

/** URL absolue signée d'une image de preuve (aperçu Discord), ou null sans origine ou sans secret. */
export function towerProofImageUrl(origin: string | null, communityId: string, attemptId: string, index: number): string | null {
  const signature = towerProofImageSignature(communityId, attemptId, index);
  return origin && signature ? `${origin}/api/tower/proof-image/${communityId}/${attemptId}/${index}?s=${signature}` : null;
}

