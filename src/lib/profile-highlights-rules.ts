/** Règles PURES du statut du moment (V05) : texte, durées, expiration. Aucune I/O. Règles : docs/SALLE_TROPHEES_STATUT.md. */

export const STATUS_MAX = 80;
export const STATUS_DURATIONS = [
  { id: "4h", label: "4 heures", hours: 4 },
  { id: "1j", label: "1 jour", hours: 24 },
  { id: "3j", label: "3 jours", hours: 72 },
  { id: "7j", label: "1 semaine", hours: 168 },
] as const;

export type StatusError = "empty" | "too_long" | "link" | "mention" | "duration";

/**
 * Nettoie puis contrôle un statut. NFKC ramène les « ＠ » et « ． » pleine largeur à leur forme simple ; les caractères invisibles sont
 * retirés (sauf le liant des émojis, ignoré pour la détection) afin qu'ils ne coupent pas une adresse en deux.
 */
export function parseStatus(text: unknown, duration: unknown, now: Date): { text: string; expiresAt: Date } | StatusError {
  const hours = STATUS_DURATIONS.find((d) => d.id === duration)?.hours;
  if (!hours) return "duration";
  if (typeof text !== "string") return "empty";
  const clean = text.normalize("NFKC").replace(/\s+/g, " ").replace(/(?!\u200D)[\p{Cc}\p{Cf}]/gu, "").trim();
  const visible = clean.replace(/\u200D/g, "");
  if (!visible) return "empty";
  if ([...clean].length > STATUS_MAX) return "too_long";
  if (/@|<[#:]/.test(visible)) return "mention";
  // Protocole, « www. » ou nom de domaine (« exemple.fr », « discord . gg/abc »).
  if (/:\/\/|www\.|[\p{L}\p{N}-]\.\p{L}{2,}|discord\s*\.\s*gg/iu.test(visible)) return "link";
  return { text: clean, expiresAt: new Date(now.getTime() + hours * 3_600_000) };
}
