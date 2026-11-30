import { createPublicKey, verify } from "node:crypto";

/**
 * Vérification de la signature Ed25519 d'un événement webhook Discord (même
 * schéma que les Interactions) : `X-Signature-Ed25519` est la signature, en
 * hexadécimal, de `X-Signature-Timestamp` concaténé au corps BRUT de la
 * requête ; la clé est la clé publique de l'application (portail développeur,
 * 32 octets en hexadécimal). Node sait vérifier Ed25519 nativement : aucune
 * dépendance.
 */

// SPKI DER d'une clé publique Ed25519 = ce préfixe de 12 octets + la clé brute.
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const HEX = /^[0-9a-f]+$/i;
const PUBLIC_KEY_HEX_LENGTH = 64;
const SIGNATURE_HEX_LENGTH = 128;
/** Écart maximal entre l'horodatage signé et l'horloge du serveur : un corps signé ancien n'est jamais rejoué (S03, docs/SECURITE.md). */
export const MAX_SIGNATURE_AGE_SECONDS = 300;

export interface DiscordSignatureInput {
  publicKeyHex: string;
  signatureHex: string | null;
  timestamp: string | null;
  rawBody: string;
  /** Horloge injectable pour les tests (millisecondes). */
  nowMs?: number;
}

/** `true` seulement si la signature est valide ET récente ; tout le reste (en-tête absent, horodatage hors fenêtre, hexadécimal invalide, mauvaise longueur) vaut `false`, sans exception. */
export function verifyDiscordSignature(input: DiscordSignatureInput): boolean {
  const { publicKeyHex, signatureHex, timestamp, rawBody } = input;
  if (!signatureHex || !timestamp) return false;
  const stamp = Number(timestamp);
  if (!Number.isFinite(stamp) || Math.abs((input.nowMs ?? Date.now()) / 1000 - stamp) > MAX_SIGNATURE_AGE_SECONDS) return false;
  if (publicKeyHex.length !== PUBLIC_KEY_HEX_LENGTH || !HEX.test(publicKeyHex)) return false;
  if (signatureHex.length !== SIGNATURE_HEX_LENGTH || !HEX.test(signatureHex)) return false;
  try {
    const key = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(publicKeyHex, "hex")]),
      format: "der",
      type: "spki",
    });
    return verify(null, Buffer.from(timestamp + rawBody), key, Buffer.from(signatureHex, "hex"));
  } catch {
    // Contrat de la fonction : une clé que Node refuse de charger est une
    // vérification échouée, jamais une exception remontée à la route.
    return false;
  }
}
