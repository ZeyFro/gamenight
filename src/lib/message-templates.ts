import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import type { MessageCategory } from "@prisma/client";

export const BADGE_LIGHTNING_TEMPLATE = "⚡ {user} débloque {badge_icon} {badge_name} ({rarity}) !";
const OLD_BADGE_TEMPLATES = new Set([
  "⚡ {user} unlock {badge_icon} {badge_name}, {rarity} édition !",
  "⚡ {user} débloque {badge_icon} {badge_name}, édition {rarity} !",
]);

export type MessageVariables = Record<string, string>;

export * from "./message-template-fields";

/**
 * Repli hardcodé utilisé quand aucun `MessageTemplate` actif n'existe pour
 * une catégorie donnée — ne devrait arriver qu'avant le premier seed, ou
 * si tous les messages d'une catégorie ont été désactivés/supprimés
 * depuis `/admin/messages`. Jamais de message vide ou d'échec silencieux.
 */
const FALLBACKS: Record<MessageCategory, string> = {
  SESSION_CREATED: "📣 Nouvelle soirée créée pour {date} à {heure}",
  SESSION_MODIFIED: "⚠️ Soirée décalée : nouveau créneau {date} à {heure}",
  REMINDER_24H: "🎮 Rappel : {jeu} à {heure} ! {pote}",
  REMINDER_2H: "🎮 Rappel : {jeu} à {heure} ! {pote}",
  LEVEL_UP: "🎉 {user} passe niveau {nouveau_niveau} — désormais {titre} !",
  SESSION_AWARDS: "🏆 Les awards de la soirée :\n{gagnants}",
  BADGE_UNLOCKED: "🏆 {user} débloque {badge_icon} {badge_name} ({rarity})",
};

/**
 * Filet de sécurité pour `substituteVariables` : texte générique lisible
 * substitué à une variable qui apparaît dans un template mais n'a pas été
 * fournie pour cet envoi précis. Couvre toutes les variables connues de
 * `CATEGORY_VARIABLES`, toutes catégories confondues (une même clé comme
 * {createur} n'a besoin que d'une seule entrée ici).
 */
const GENERIC_VARIABLE_FALLBACKS: Record<string, string> = {
  heure: "l'heure",
  date: "la date",
  createur: "quelqu'un",
  ancienne_heure: "l'ancienne heure",
  ancienne_date: "l'ancienne date",
  pote: "un pote",
  jeu: "le jeu",
  user: "quelqu'un",
  ancien_niveau: "l'ancien niveau",
  nouveau_niveau: "le nouveau niveau",
  titre: "un titre",
  rang: "un rang",
  gagnants: "les gagnants",
  badge_name: "un badge",
  badge_icon: "🏆",
  rarity: "une rareté",
};

/**
 * Remplace les variables du modèle en un seul passage. Les valeurs (noms,
 * jeux…) sont littérales : ni `$&`, ni `{jeu}` contenu dans un pseudo ne
 * déclenchent de remplacement supplémentaire. Bug corrigé (texte "à trous", ex.
 * "c'est  à 20h" avec {jeu} substitué par du vide) : toute variable
 * restante après la substitution normale — typiquement `{jeu}` utilisée
 * par erreur dans un message coché `SESSION_CREATED`, qui n'a pas cette
 * variable — n'est plus retirée en silence. Elle est remplacée par un
 * texte générique lisible (`GENERIC_VARIABLE_FALLBACKS`) et loggée en
 * warning côté serveur, pour rester repérable même si un message invalide
 * passe malgré tout (le vrai filet de sécurité est maintenant en amont :
 * `/admin/messages` bloque la sauvegarde d'un tel message à la source,
 * voir `findInvalidCategoryVariables` — ceci reste une dernière défense,
 * pas la validation elle-même).
 */
export function substituteVariables(
  template: string,
  vars: MessageVariables
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_match, key: string) => {
    if (Object.hasOwn(vars, key)) return vars[key];
    logger.warn(
      "message-templates",
      `Variable {${key}} non fournie pour ce message — remplacée par un texte générique. Ce message est probablement coché pour une catégorie où {${key}} n'existe pas (voir /admin?tab=messages).`,
      { key, template }
    );
    return GENERIC_VARIABLE_FALLBACKS[key] ?? key.replaceAll("_", " ");
  });
}

/**
 * Tire un message actif au hasard parmi les `MessageTemplate` dont
 * `categories` contient `category`, puis substitue les variables. Point
 * d'entrée unique pour toutes les catégories de `ALL_MESSAGE_CATEGORIES`
 * — le résultat de vote (F6) n'y passe pas, c'est un embed structuré
 * indépendant.
 */
export async function pickMessageTemplate(
  category: MessageCategory,
  vars: MessageVariables
): Promise<string> {
  const templates = await prisma.messageTemplate.findMany({
    where: { active: true, categories: { has: category } },
  });

  const text =
    templates.length > 0
      ? templates[Math.floor(Math.random() * templates.length)].text
      : FALLBACKS[category];

  // Le seed ne remplace jamais les modèles déjà enregistrés par la communauté.
  if (category === "BADGE_UNLOCKED" && OLD_BADGE_TEMPLATES.has(text)) {
    return substituteVariables(BADGE_LIGHTNING_TEMPLATE, vars);
  }
  return substituteVariables(text, vars);
}
