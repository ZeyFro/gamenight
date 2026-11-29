export const SESSION_NAME_MAX_LENGTH = 80;

/** Nom facultatif d'une soirée : espaces compactés, caractères de contrôle retirés ; `""` → `null`. `undefined` si trop long. */
export function parseSessionName(raw: unknown): string | null | undefined {
  const text = String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return text.length > SESSION_NAME_MAX_LENGTH ? undefined : text;
}
