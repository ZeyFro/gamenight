import { publicAppOrigin } from "@/lib/app-url";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Lien d'invitation UNIQUE d'une équipe (« Rejoindre l'équipe X »), sans table ni colonne : un jeton SIGNÉ (HMAC-SHA256) de
 * l'identifiant de l'équipe et d'une fenêtre de 30 jours, avec une clé tirée du secret de session déjà présent (`AUTH_SECRET`,
 * séparation de domaine par un préfixe : un jeton de session ne vaut jamais jeton d'équipe, et inversement).
 *
 * - Non devinable : 128 bits de signature, comparaison en temps constant ; sans `AUTH_SECRET` (ou trop court) aucun jeton n'existe
 *   ni ne s'accepte (échec fermé).
 * - Stable pendant la fenêtre (le chef copie le même lien), accepté pendant la fenêtre courante et la précédente : un lien vit donc
 *   30 à 60 jours, puis meurt seul ; le chef en copie un nouveau depuis la page Équipes.
 * - Il ne donne AUCUN droit en soi : la page d'arrivée exige une connexion, puis `joinCommunityTeam` applique les règles de
 *   `/equipe rejoindre` (membre actif de la communauté, recrutement ouvert, capacité, une équipe par joueur, délai après départ).
 * - Révocation : fermer le recrutement désactive le lien tout de suite (`closed`). Une régénération À LA DEMANDE (invalider un lien
 *   diffusé alors que le recrutement reste ouvert) demanderait une valeur stockée par équipe : migration, non faite ici.
 */
export const TEAM_INVITE_LINK_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const DOMAIN = "gamenight:team-invite-link:v1";
const MIN_SECRET_LENGTH = 16;
const MAC_LENGTH = 32;
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{1,191}\.[0-9a-z]{1,8}\.[A-Za-z0-9_-]{32}$/;

function secret(): string | null {
  const value = process.env.AUTH_SECRET;
  return value && value.length >= MIN_SECRET_LENGTH ? value : null;
}

function mac(teamId: string, windowIndex: number, key: string): string {
  return createHmac("sha256", key).update(`${DOMAIN}:${teamId}:${windowIndex}`).digest("base64url").slice(0, MAC_LENGTH);
}

const windowOf = (now: number) => Math.floor(now / TEAM_INVITE_LINK_WINDOW_MS);

/** Jeton du lien d'invitation de l'équipe, ou null sans secret configuré. */
export function createTeamInviteToken(teamId: string, now: number = Date.now()): string | null {
  const key = secret();
  if (!key || !/^[A-Za-z0-9_-]{1,191}$/.test(teamId)) return null;
  const windowIndex = windowOf(now);
  return `${teamId}.${windowIndex.toString(36)}.${mac(teamId, windowIndex, key)}`;
}

/** Identifiant de l'équipe si le jeton est authentique et dans sa fenêtre de validité, sinon null (aucune raison n'est distinguée). */
export function verifyTeamInviteToken(token: string, now: number = Date.now()): string | null {
  const key = secret();
  if (!key || !TOKEN_SHAPE.test(token)) return null;
  const [teamId, windowText, signature] = token.split(".");
  const windowIndex = parseInt(windowText, 36);
  const current = windowOf(now);
  if (!Number.isSafeInteger(windowIndex) || windowIndex > current || windowIndex < current - 1) return null;
  const expected = Buffer.from(mac(teamId, windowIndex, key));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected) ? teamId : null;
}

/** Chemin (sans origine) de la page d'arrivée du lien. */
export const teamInviteLinkPath = (token: string) => `/equipes/rejoindre/${token}`;

/** Adresse complète à copier : origine publique de l'application (`publicAppOrigin`) puis le chemin. */
export function teamInviteLinkUrl(token: string): string {
  // Affiché dans le site, jamais envoyé : en développement, l'adresse locale reste utile à copier.
  return `${publicAppOrigin() ?? process.env.AUTH_URL?.replace(/\/+$/, "") ?? ""}${teamInviteLinkPath(token)}`;
}
