import { TEAM_COMMAND_MAX_MEMBERS, TEAM_INVITATION_TTL_MS, teamLeaveBlockMessage } from "@/lib/community-team-command-rules";
import { teamCooldownMessage } from "@/lib/team-cooldown";

/**
 * Messages de la page Équipes pour les mêmes règles que `/equipe` (Discord). Fonctions et tables PURES : le site passe par les
 * mêmes services (`inviteDiscordMemberToTeam`, `answerTeamInvitation`, `setTeamMemberTitle`, `dissolveCommunityTeam`,
 * `leaveCommunityTeam`) et ne duplique aucune règle ; seuls les libellés changent (pas de commande à taper).
 * Le code de résultat passe dans l'URL (`?result=`) : il n'est affiché que s'il figure dans ces tables.
 */
const days = Math.round(TEAM_INVITATION_TTL_MS / 86_400_000);

export const TEAM_SITE_INVITE_MESSAGES = {
  invited: `Invitation envoyée par message privé (valable ${days} jours). Si ses messages privés sont fermés, tu en seras prévenu.`,
  already_invited: `Cette personne a déjà une invitation en attente pour ton équipe (valable ${days} jours).`,
  unavailable: "Les équipes ne sont pas disponibles pour ton compte GameNight.",
  closed: "Le recrutement de cette équipe est fermé : elle n’accepte plus de nouvelles invitations.",
  no_team: "Tu n’as pas d’équipe : crée la tienne d’abord.",
  self: "Tu fais déjà partie de ton équipe.",
  invitee_unknown: "Cette personne doit d’abord se connecter à GameNight avant de pouvoir être invitée.",
  invitee_not_member: "Cette personne n’est pas membre actif de cette communauté.",
  already_member: "Cette personne fait déjà partie de ton équipe.",
  invitee_in_team: "Cette personne fait déjà partie d’une équipe de cette communauté : elle doit d’abord la quitter.",
  /** Texte de repli sans date ; la page affiche la date de fin lue dans `?until=` (`cooldownResultMessage`). */
  cooldown: teamCooldownMessage("other", null),
  full: `Ton équipe est complète (${TEAM_COMMAND_MAX_MEMBERS} joueurs).`,
  too_many_pending: "Trop d’invitations sont en attente pour ton équipe : attends que certaines soient acceptées ou expirent.",
  dm_off: "Cette personne a choisi de ne pas recevoir de messages privés du bot : elle peut rejoindre une équipe qui recrute depuis cette page.",
  delivery_off: "Les invitations par message privé ne sont pas encore activées : la personne peut rejoindre une équipe qui recrute depuis cette page.",
  rate: "Trop d’invitations en peu de temps : réessaie dans un instant.",
  queue_error: "L’invitation n’a pas pu être envoyée pour le moment : réessaie dans un instant.",
} as const;
export type TeamSiteInviteCode = keyof typeof TEAM_SITE_INVITE_MESSAGES;

export const TEAM_SITE_ANSWER_MESSAGES = {
  accepted: "Bienvenue dans l’équipe ! L’accès à son salon privé est activé dans quelques instants.",
  declined: "Invitation refusée : tu ne rejoins pas cette équipe.",
  already_member: "Tu fais déjà partie de cette équipe.",
  already_accepted: "Tu as déjà accepté cette invitation.",
  already_declined: "Tu as déjà refusé cette invitation : demande une nouvelle invitation si tu changes d’avis.",
  expired: "Cette invitation a expiré : demande une nouvelle invitation.",
  cancelled: "Cette invitation n’est plus valable.",
  closed: "Cette équipe a fermé son recrutement et cette invitation ne peut plus être acceptée.",
  stale: "Cette invitation a déjà été utilisée : demande une nouvelle invitation.",
  dissolved: "Cette équipe n’existe plus.",
  full: "Cette équipe est complète.",
  already_team: "Tu fais déjà partie d’une équipe de cette communauté : quitte-la d’abord, puis redemande une invitation.",
  cooldown: teamCooldownMessage("self", null),
  unavailable: "Les équipes ne sont pas disponibles pour ton compte GameNight.",
  not_found: "Cette invitation ne t’est pas destinée ou n’existe plus.",
} as const;
export type TeamSiteAnswerCode = keyof typeof TEAM_SITE_ANSWER_MESSAGES;

export const TEAM_SITE_TITLE_MESSAGES = {
  set: "Titre enregistré. Les titres sont honorifiques : ils ne donnent aucun droit.",
  unavailable: "Les équipes ne sont pas disponibles pour ton compte GameNight.",
  no_team: "Tu n’as pas d’équipe.",
  not_creator: "Seul le créateur de l’équipe peut donner un titre.",
  target_unknown: "Cette personne n’a pas de compte GameNight.",
  target_not_member: "Cette personne ne fait pas partie de ton équipe.",
  invalid: "Le titre doit faire de 1 à 24 caractères, sans mention, lien ni mise en forme.",
} as const;
export type TeamSiteTitleCode = keyof typeof TEAM_SITE_TITLE_MESSAGES;

export const TEAM_SITE_DISSOLVE_MESSAGES = {
  not_creator: "Seul le créateur de l’équipe peut la dissoudre. Pour partir, utilise « Quitter l’équipe ».",
  dissolved: "Équipe dissoute : ses membres sont libérés et son salon privé va être supprimé.",
} as const;

export const TEAM_SITE_LINK_MESSAGES = {
  invalid: "Ce lien d’invitation n’est plus valable : demande un nouveau lien au chef de l’équipe.",
  rate: "Trop d’essais avec des liens invalides : réessaie dans un quart d’heure.",
  application_required: "Cette équipe recrute sur candidature : utilise l’onglet Candidatures plutôt que ce lien de recrutement direct.",
} as const;

/** Codes de résultat (`?result=`) des actions d'équipe du site, tous préfixés pour ne pas entrer en collision avec les anciens. */
export const TEAM_SITE_RESULTS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(TEAM_SITE_INVITE_MESSAGES).map(([code, message]) => [`invite_${code}`, message])),
  ...Object.fromEntries(Object.entries(TEAM_SITE_ANSWER_MESSAGES).map(([code, message]) => [`answer_${code}`, message])),
  ...Object.fromEntries(Object.entries(TEAM_SITE_TITLE_MESSAGES).map(([code, message]) => [`title_${code}`, message])),
  ...Object.fromEntries(Object.entries(TEAM_SITE_DISSOLVE_MESSAGES).map(([code, message]) => [`dissolve_${code}`, message])),
  ...Object.fromEntries(Object.entries(TEAM_SITE_LINK_MESSAGES).map(([code, message]) => [`link_${code}`, message])),
  // Départ refusé : le MÊME texte que `/equipe quitter` (fonction pure partagée), adapté au site pour le dernier membre.
  active_challenges: teamLeaveBlockMessage("active_challenges"),
  open_report_or_appeal: teamLeaveBlockMessage("open_report_or_appeal"),
  confirm_dissolution: teamLeaveBlockMessage("confirm_dissolution", { isCreator: false }),
  leader: teamLeaveBlockMessage("leader"),
};
