/**
 * Délai après un départ d'équipe : 7 jours avant de rejoindre ou créer une autre équipe (`Membership.lastTeamLeftAt`).
 * Fonctions PURES partagées par le site et `/equipe` : tout message de refus pour délai donne la DATE DE FIN, jamais « 7 jours »
 * seuls, pour que la personne sache quand réessayer.
 */
export const TEAM_REJOIN_WAIT_MS = 7 * 24 * 60 * 60 * 1000;

/** Fin du délai pour un dernier départ à `lastTeamLeftAt` ; null si aucun départ ou délai déjà écoulé à `now`. */
export function teamCooldownEnd(lastTeamLeftAt: Date | null | undefined, now: number = Date.now()): Date | null {
  if (!lastTeamLeftAt) return null;
  const end = lastTeamLeftAt.getTime() + TEAM_REJOIN_WAIT_MS;
  return end > now ? new Date(end) : null;
}

const PARIS_FORMAT = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** « lun. 7 déc. à 21:00 » (fuseau Europe/Paris, jamais celui du serveur). */
export function formatTeamCooldownEnd(end: Date): string {
  const part = (type: Intl.DateTimeFormatPartTypes) => PARIS_FORMAT.formatToParts(end).find((p) => p.type === type)?.value ?? "";
  return `${part("weekday")} ${part("day")} ${part("month")} à ${part("hour")}:${part("minute")}`;
}

/**
 * Message de refus pour délai, avec la DATE DE FIN : « Tu ne peux pas rejoindre ni créer d’équipe jusqu’au lun. 7 déc. à 21:00
 * (heure de Paris, 7 jours après ton dernier départ). » `who` : la personne qui lit (« self ») ou une autre (invitation, candidature).
 * Sans date connue (ligne introuvable), le délai de 7 jours est dit sans date.
 */
export function teamCooldownMessage(who: "self" | "other", end: Date | null | undefined): string {
  const subject = who === "self" ? "Tu ne peux pas rejoindre ni créer de famille" : "Cette personne ne peut pas rejoindre de famille";
  const reason = who === "self" ? "ton dernier départ" : "son dernier départ";
  return end
    ? `${subject} jusqu’au ${formatTeamCooldownEnd(end)} (heure de Paris, 7 jours après ${reason}).`
    : `${subject} pendant 7 jours après ${reason}.`;
}

/** Paramètre d'URL `until` (millisecondes) du site : borné à 8 jours dans l'avenir, sinon ignoré (jamais une date arbitraire affichée). */
export function parseCooldownParam(raw: string | undefined, now: number = Date.now()): Date | null {
  if (!raw || !/^\d{10,14}$/.test(raw)) return null;
  const value = Number(raw);
  return value > now - 60_000 && value <= now + TEAM_REJOIN_WAIT_MS + 60_000 ? new Date(value) : null;
}

const SELF_COOLDOWN_CODES = new Set(["cooldown", "answer_cooldown"]);
const OTHER_COOLDOWN_CODES = new Set(["invite_cooldown", "applicant_cooldown"]);
const LEFT_CODES = new Set(["left", "dissolved_last_member", "dissolve_dissolved"]);

/**
 * Message d'un code de résultat du site (`?result=`) : les refus pour délai prennent la date de fin lue dans `?until=` ; un départ
 * ajoute la date à partir de laquelle on pourra rejoindre une autre équipe. Tout autre code garde son texte de base.
 */
export function cooldownResultMessage(code: string, base: string | undefined, until: Date | null): string | undefined {
  if (SELF_COOLDOWN_CODES.has(code)) return teamCooldownMessage("self", until);
  if (OTHER_COOLDOWN_CODES.has(code)) return teamCooldownMessage("other", until);
  if (base && until && LEFT_CODES.has(code)) return `${base} Tu pourras rejoindre ou créer une autre famille à partir du ${formatTeamCooldownEnd(until)} (heure de Paris).`;
  return base;
}
