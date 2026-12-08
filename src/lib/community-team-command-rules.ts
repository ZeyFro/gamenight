/**
 * Règles PURES de `/equipe` (création par le nom seul, invitations, titres honorifiques, messages de blocage du départ).
 * Aucune dépendance : réutilisable par le site (`teamLeaveBlockMessage`) comme par les commandes Discord.
 */

/** Taille maximale d'une équipe créée par `/equipe creer` : un groupe d'amis de 30 à 50 joueurs doit tenir. Égale à `MAX_MEMBERS_PER_SPACE` (un salon Discord privé reste sous les 100 surcharges de permission), garde : test. */
export const TEAM_COMMAND_MAX_MEMBERS = 50;
/** Valeurs de remplissage des champs obligatoires du modèle pour une équipe créée par son seul nom. */
export const TEAM_COMMAND_DEFAULT_DESCRIPTION = "Équipe créée depuis Discord.";
export const TEAM_COMMAND_DEFAULT_PLATFORM = "Multiplateforme";

/** Une invitation envoyée par `/equipe inviter` expire au bout de 7 jours. */
export const TEAM_INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Garde-fou anti-spam : invitations en attente (non expirées) par équipe. Au-dessus de la taille maximale pour qu'une équipe de 50 puisse inviter en série. */
export const MAX_PENDING_TEAM_INVITATIONS = 100;
/** Délai de validité d'un bouton de confirmation de dissolution (message privé, jamais un jeton d'autorité). */
export const TEAM_DISSOLVE_CONFIRM_TTL_MS = 5 * 60 * 1000;

export const TEAM_NAME_MIN = 3;
export const TEAM_NAME_MAX = 32;
export const TEAM_TITLE_MAX = 24;

const NAME_CHARACTERS = /^[\p{L}\p{N}][\p{L}\p{N} '’.&!?,()+-]*$/u;
/** Lien déguisé : schéma, `www.`, ou domaine courant (le point est autorisé pour « Dr. Mario »). */
const LINK_LIKE = /(?:https?:|www\.|discord\.gg|discord\.com|\b[\p{L}\p{N}-]+\.(?:com|gg|fr|net|org|io|me|gl|ly|tv|xyz)\b)/iu;

// Contrôles C0, espaces et marques de formatage invisibles (U+200B à U+200F, U+2028 à U+202F, U+2060, U+FEFF).
const INVISIBLE = new RegExp("[\\u0000-\\u001f\\u007f\\u200b-\\u200f\\u2028-\\u202f\\u2060\\ufeff]+", "g");

function collapse(raw: string): string {
  return raw.normalize("NFC").replace(INVISIBLE, " ").replace(/\s+/g, " ").trim();
}

export type TeamTextResult = { ok: true; value: string } | { ok: false; message: string };

/** Nom d'une équipe créée par `/equipe creer` : 3 à 32 caractères, lettres, chiffres, espaces et quelques signes ; ni mention, ni salon, ni lien. */
export function parseTeamName(raw: string): TeamTextResult {
  const value = collapse(raw);
  const length = Array.from(value).length;
  if (length < TEAM_NAME_MIN || length > TEAM_NAME_MAX) {
    return { ok: false, message: `Le nom de l’équipe doit faire de ${TEAM_NAME_MIN} à ${TEAM_NAME_MAX} caractères.` };
  }
  if (LINK_LIKE.test(value) || !NAME_CHARACTERS.test(value)) {
    return { ok: false, message: "Le nom de l’équipe ne peut contenir que des lettres, des chiffres, des espaces et - ' . & ! ? , ( ) + : pas de mention, de lien ni de mise en forme." };
  }
  return { ok: true, value };
}

export const TEAM_TITLE_KEYWORDS = { chef: "Chef", adjoint: "Adjoint", membre: "Membre" } as const;

/**
 * Titre honorifique : « chef », « adjoint », « membre » (casse libre) ou un texte libre court (24 caractères au plus,
 * sans mention ni lien). `value: null` = titre par défaut (« membre » efface le titre). Un titre ne donne JAMAIS de droit.
 */
export function parseTeamTitle(raw: string): { ok: true; value: string | null } | { ok: false; message: string } {
  const value = collapse(raw);
  const key = value.toLocaleLowerCase("fr-FR");
  if (key === "membre") return { ok: true, value: null };
  if (key === "chef" || key === "adjoint") return { ok: true, value: TEAM_TITLE_KEYWORDS[key] };
  const length = Array.from(value).length;
  if (length < 1 || length > TEAM_TITLE_MAX) return { ok: false, message: `Le titre doit faire de 1 à ${TEAM_TITLE_MAX} caractères.` };
  if (LINK_LIKE.test(value) || !NAME_CHARACTERS.test(value)) {
    return { ok: false, message: "Le titre ne peut contenir que des lettres, des chiffres, des espaces et - ' . & ! ? , ( ) + : pas de mention, de lien ni de mise en forme." };
  }
  return { ok: true, value };
}

/** Titre affiché : le titre posé, sinon « Chef » pour le responsable et « Membre » pour les autres. */
export function displayTeamTitle(title: string | null | undefined, isLeader: boolean): string {
  return title ?? (isLeader ? TEAM_TITLE_KEYWORDS.chef : TEAM_TITLE_KEYWORDS.membre);
}

/** Titre d'un défi tronqué proprement pour un message (sans mise en forme ni mention, 60 caractères au plus, « … » si coupé). */
export function challengeTitleForMessage(title: string | null | undefined): string | null {
  const clean = (title ?? "").replace(/[@#`*_~|<>\\]/g, "").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  const chars = Array.from(clean);
  return chars.length > 60 ? `${chars.slice(0, 59).join("").trimEnd()}…` : clean;
}

export type TeamLeaveBlockReason = "active_challenges" | "open_report_or_appeal" | "confirm_dissolution" | "leader";

/**
 * Message qui dit QUOI FAIRE quand le départ (ou la dissolution) est refusé. Fonction pure partagée par `/equipe quitter`,
 * `/equipe dissoudre` et le site. `isCreator` précise la voie de dissolution proposée au dernier membre.
 */
export function teamLeaveBlockMessage(reason: TeamLeaveBlockReason, context: { isCreator?: boolean; challengeTitle?: string | null } = {}): string {
  switch (reason) {
    case "active_challenges": {
      const named = context.challengeTitle ? ` « ${context.challengeTitle} »` : "";
      return `Ton équipe a un défi d’équipe en cours${named} : termine-le, ou demande à un arbitre (Gérer le serveur) de le retirer avec \`/tower-admin retirer-defi\` (option \`equipe\`), puis réessaie.`;
    }
    case "open_report_or_appeal":
      return "Un signalement ou une contestation est encore ouvert sur ton équipe : attends qu’un modérateur l’ait clos (ou écris au staff), puis réessaie.";
    case "confirm_dissolution":
      return context.isCreator
        ? "Tu es le dernier membre : quitter dissout l’équipe et supprime son salon. Si c’est ce que tu veux, utilise `/equipe dissoudre` et confirme."
        : "Tu es le dernier membre : quitter dissout l’équipe et supprime son salon. Confirme depuis GameNight (page Équipes), en cochant « Confirmer la dissolution ».";
    case "leader":
      return "Tu es seul dans l’équipe : tu ne peux la quitter qu’en la dissolvant. Utilise `/equipe dissoudre` (réservé au créateur) ou confirme depuis GameNight (page Équipes).";
  }
}

/**
 * Capacité EFFECTIVE d'une équipe : la règle des 50 de `/equipe`, jamais moins. Les équipes créées avant `/equipe creer` par l'ancien
 * formulaire (2 à 8 joueurs, valeur gardée dans `maxMembers`) ne sont plus plafonnées à leur ancienne valeur ; une ligne qui dirait
 * davantage que 50 est conservée (aucun membre n'est jamais retiré).
 */
export function teamCapacity(maxMembers: number): number {
  return Math.max(maxMembers, TEAM_COMMAND_MAX_MEMBERS);
}
