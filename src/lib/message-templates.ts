import { prisma } from "@/lib/prisma";
import type { MessageCategory } from "@prisma/client";
import { substituteVariables, MessageVariables, BADGE_LIGHTNING_TEMPLATE } from "@/lib/message-template-rules";

export * from "@/lib/message-template-rules";

const OLD_BADGE_TEMPLATES = new Set([
  "⚡ {user} unlock {badge_icon} {badge_name}, {rarity} édition !",
  "⚡ {user} débloque {badge_icon} {badge_name}, édition {rarity} !",
]);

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
