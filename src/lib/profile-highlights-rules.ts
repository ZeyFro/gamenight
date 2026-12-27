/** Règles PURES du statut du moment (V05) : texte, durées, expiration. Aucune I/O. Règles : docs/SALLE_TROPHEES_STATUT.md. */

export const STATUS_MAX = 80;
export const STATUS_DURATIONS = [
  { id: "4h", label: "4 heures", hours: 4 },
  { id: "1j", label: "1 jour", hours: 24 },
  { id: "3j", label: "3 jours", hours: 72 },
  { id: "7j", label: "1 semaine", hours: 168 },
] as const;

export type StatusError = "empty" | "too_long" | "link" | "mention" | "duration";

/** Protocole, « www. », « discord . gg », adresse IP, nom suivi d'une extension connue (« exemple.fr ») ou d'un chemin. Liste
 * fermée d'extensions : « 21h.Qui vient ? » ou « Niv.max » ne sont pas des adresses. */
const LINK = /:\/\/|www\.|discord\s*\.\s*gg|(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])|[\p{L}\p{N}-]\.(?:(?:com|net|org|fr|be|ch|ca|eu|uk|de|es|it|us|ru|gg|io|tv|me|ly|co|to|gl|xyz|info|app|dev|link|site|online|shop|store|club|live)(?![\p{L}\p{N}])|\p{L}{2,}\/)/iu;

/**
 * Nettoie puis contrôle un statut. NFKC ramène les « ＠ » et « ． » pleine largeur à leur forme simple. Les contrôles retirent les caractères
 * invisibles, sauf ceux qui composent un émoji affiché (liant, étiquettes des drapeaux). Vide et détection se jugent sur ce qui se VOIT :
 * sans les caractères ignorables ni le braille blanc, pour qu'ils ne fassent ni un statut vide ni une adresse coupée en deux.
 */
export function parseStatus(text: unknown, duration: unknown, now: Date): { text: string; expiresAt: Date } | StatusError {
  const hours = STATUS_DURATIONS.find((d) => d.id === duration)?.hours;
  if (!hours) return "duration";
  if (typeof text !== "string") return "empty";
  const clean = text.normalize("NFKC").replace(/\s+/g, " ").replace(/(?![\u200D\u{E0020}-\u{E007F}])[\p{Cc}\p{Cf}]/gu, "").trim();
  const visible = clean.replace(/[\p{Default_Ignorable_Code_Point}\u2800]/gu, "").trim();
  if (!visible) return "empty";
  if ([...clean].length > STATUS_MAX) return "too_long";
  if (/@|<[#:]/.test(visible)) return "mention";
  // « 。 » (U+3002) vaut un point dans un nom de domaine, et NFKC ne le ramène pas.
  if (LINK.test(visible.replace(/\u3002/g, "."))) return "link";
  return { text: clean, expiresAt: new Date(now.getTime() + hours * 3_600_000) };
}
