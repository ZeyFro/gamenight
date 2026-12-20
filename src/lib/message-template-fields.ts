import type { MessageCategory } from "@prisma/client";

/** Un message Discord est limité à 2000 caractères : marge pour les variables substituées (pseudos, jeux). */
export const MAX_MESSAGE_TEXT_LENGTH = 1500;

/**
 * Fins de ligne en LF puis trim : le navigateur peut envoyer CRLF alors que le
 * formulaire compte chaque saut de ligne pour 1 caractère. Sans cette
 * normalisation, un texte accepté côté client serait refusé par le serveur.
 */
export function normalizeMessageText(raw: string): string {
  return raw.replace(/\r\n?/g, "\n").trim();
}

export const ALL_MESSAGE_CATEGORIES: MessageCategory[] = [
  "SESSION_CREATED",
  "SESSION_MODIFIED",
  "REMINDER_24H",
  "REMINDER_2H",
  "LEVEL_UP",
  "SESSION_AWARDS",
  "BADGE_UNLOCKED",
];

export const CATEGORY_LABELS: Record<MessageCategory, string> = {
  SESSION_CREATED: "Création de soirée",
  SESSION_MODIFIED: "Modification de soirée",
  // PR 31 (2/4, Bloc A) : le timing des rappels devient configurable par
  // le créateur (`Session.reminderTimings`), donc ces deux catégories ne
  // correspondent plus littéralement à "24h avant"/"2h avant" — elles
  // restent les deux seuls tons de message disponibles ("loin"/hype vs
  // "proche"/urgent), choisi pour un timing donné via `isCloseReminder`
  // (seuil 3h, cf. src/lib/reminder-timings.ts). Libellés gardés
  // proches de l'original pour rester immédiatement compréhensibles sur
  // /admin?tab=messages, sans laisser croire à une correspondance exacte.
  REMINDER_24H: "Rappel (loin — ≥3h avant)",
  REMINDER_2H: "Rappel (proche — <3h avant)",
  LEVEL_UP: "Passage de niveau",
  SESSION_AWARDS: "Awards de récompenses",
  BADGE_UNLOCKED: "Badge débloqué",
};

/**
 * Variables réellement substituées pour chaque catégorie (cf.
 * `sendSessionCreatedNotification`/`sendSessionModifiedNotification`/
 * `sendSessionReminder`) — source de vérité unique, utilisée à la fois
 * pour l'aide contextuelle de `/admin/messages` et pour calculer
 * `MessageTemplate.variables` (champ informationnel, jamais saisi
 * librement : toujours dérivé des catégories cochées pour ne jamais
 * partir en désync).
 */
export const CATEGORY_VARIABLES: Record<MessageCategory, string[]> = {
  SESSION_CREATED: ["heure", "date", "createur"],
  SESSION_MODIFIED: [
    "heure",
    "date",
    "createur",
    "ancienne_heure",
    "ancienne_date",
  ],
  REMINDER_24H: ["pote", "jeu", "heure"],
  REMINDER_2H: ["pote", "jeu", "heure"],
  LEVEL_UP: ["user", "ancien_niveau", "nouveau_niveau", "titre", "rang"],
  SESSION_AWARDS: ["gagnants"],
  BADGE_UNLOCKED: ["user", "badge_name", "badge_icon", "rarity"],
};

export function variablesForCategories(categories: MessageCategory[]): string[] {
  return Array.from(new Set(categories.flatMap((c) => CATEGORY_VARIABLES[c])));
}

export interface InvalidCategoryVariable {
  category: MessageCategory;
  variable: string;
}

/**
 * Pour CHAQUE catégorie cochée individuellement (pas l'union de
 * `variablesForCategories`), vérifie que toutes les variables utilisées
 * dans `text` lui sont autorisées. Bug corrigé (remonté en prod) : un
 * message coché à la fois `REMINDER_24H` et `SESSION_CREATED` avec
 * `{jeu}` passait la validation "union" (puisque `{jeu}` existe bien pour
 * REMINDER_24H) alors que `SESSION_CREATED` seul ne le supporte pas —
 * envoyé tel quel à la création d'une session, `{jeu}` n'avait jamais de
 * valeur et laissait un trou dans le texte. Utilisé à la fois par le
 * formulaire (`MessageTemplateForm`, blocage à la saisie), les server
 * actions (`admin/messages/actions.ts`, filet de sécurité) et le script
 * `fix-invalid-templates.mjs` (désactivation des templates déjà en base).
 */
export function findInvalidCategoryVariables(
  text: string,
  categories: MessageCategory[]
): InvalidCategoryVariable[] {
  const usedVars = Array.from(
    new Set(Array.from(text.matchAll(/\{([a-zA-Z0-9_]+)\}/g)).map((m) => m[1]))
  );

  const invalid: InvalidCategoryVariable[] = [];
  for (const category of categories) {
    for (const variable of usedVars) {
      if (!CATEGORY_VARIABLES[category].includes(variable)) {
        invalid.push({ category, variable });
      }
    }
  }
  return invalid;
}
