import type { Community } from "@prisma/client";
import { isAccountDeletionEnabled } from "@/lib/account-deletion-flag";
import { isFriendsEnabled } from "@/lib/friends-rules";
import { isNewDesignEnabled } from "@/lib/appearance";
import { isCommunityPickerEnabled } from "@/lib/community-picker";
import { isNotificationCenterEnabled } from "@/lib/game-ping-optin";
import { isMissionsEnabled } from "@/lib/missions/config";
import { isTcgEnabled } from "@/lib/tcg/config";
import { isTonightEnabled } from "@/lib/tonight-rules";
import { isV6Enabled } from "@/lib/v6";
import { isClose, normalizeText } from "./text";

export type HelpCommunity = Pick<Community, "communityTeamsEnabled" | "playerClassifiedsEnabled" | "freeGamesEnabled" | "towerChallengesEnabled">;
export interface HelpAnswer { title: string; answer: string; href: string; link: string }
interface HelpTopic extends HelpAnswer {
  /** Débuts de mots, sans accent ; une expression compte plus qu'un mot seul. */
  keys: string[];
  /** Fonction éteinte = sujet inconnu : l'assistant n'en parle pas. */
  open?: (community: HelpCommunity) => boolean;
}

/** Les échanges sont un onglet des cartes, en V6 seulement : sans lui, l’aide n’en parle pas. */
function cardTradesOpen(env: Record<string, string | undefined> = process.env): boolean {
  return env.CARD_TRADES_ENABLED === "true" && isTcgEnabled() && isFriendsEnabled(env) && isV6Enabled(env);
}

const TOPICS: HelpTopic[] = [
  { title: "Créer une soirée", keys: ["creer une soiree", "cree une soiree", "organiser", "planifier", "soiree", "session", "evenement"], href: "/sessions", link: "Ouvrir Soirées",
    answer: "Dans Soirées, choisis une date, une heure et tes invités, puis vote pour le jeu. Tu peux aussi me l’écrire : « soirée Valheim vendredi 21h avec Paul »." },
  { title: "Modifier ou annuler une soirée", keys: ["annul", "supprimer ma soiree", "supprimer une soiree", "modifi", "deplac", "report", "decal", "mes soirees", "voir les soirees", "liste des soirees", "historique"], href: "/sessions", link: "Voir mes soirées",
    answer: "Ouvre la soirée depuis Soirées : la personne qui l’a créée peut changer la date ou l’annuler. Les soirées passées sont dans Historique." },
  { title: "Voter pour un jeu", keys: ["vot", "proposer un jeu"], href: "/sessions", link: "Ouvrir Soirées",
    answer: "Sur la page de la soirée, propose un jeu et vote. Le jeu qui a le plus de voix est retenu à la fin des votes." },
  { title: "Qui joue ce soir ?", keys: ["ce soir", "qui joue", "qui est dispo", "je suis dispo"], href: "/ce-soir", link: "Voir ce soir", open: isTonightEnabled,
    answer: "Dis à quels jeux tu peux jouer ce soir et vois qui est partant. Ça s’efface tout seul à 4 h du matin." },
  { title: "Disponibilités", keys: ["dispo", "planning", "horaire", "creneau"], href: "/disponibilites", link: "Régler mes dispos",
    answer: "Indique tes créneaux de la semaine et tes exceptions : elles servent à trouver un moment où tout le monde peut." },
  { title: "Calendrier", keys: ["calendrier", "agenda"], href: "/calendrier", link: "Ouvrir le calendrier",
    answer: "Tu y vois tes soirées et les dispos du groupe, jour par jour." },
  { title: "Jouer maintenant", keys: ["jouer maintenant", "tout de suite", "lancer une partie", "rejoindre une partie"], href: "/jouer-maintenant", link: "Jouer maintenant",
    answer: "Choisis un jeu et qui prévenir : la partie est ouverte tout de suite, sans date ni vote." },
  { title: "Roulette", keys: ["roulette", "roue", "hasard", "tirer au sort"], href: "/roulette", link: "Ouvrir la roulette",
    answer: "La roue tire un jeu au hasard parmi ceux du groupe quand personne n’arrive à se décider." },
  { title: "Tournois", keys: ["tournoi", "bracket", "competition"], href: "/tournois", link: "Voir les tournois",
    answer: "Crée un tournoi ou inscris-toi à celui d’un autre membre. Le créateur le lance puis saisit les résultats." },
  { title: "Ajouter des jeux", keys: ["ajouter un jeu", "ajouter des jeux", "bibliotheque", "ajouter mes jeux", "jeux"], href: "/bibliotheque", link: "Ouvrir la bibliothèque",
    answer: "Ta bibliothèque liste tes jeux et ceux du groupe. Ajoute les tiens pour que les jeux communs soient justes." },
  { title: "Relier Steam", keys: ["steam", "importer"], href: "/profil/jeux", link: "Ouvrir Jeux et rôles",
    answer: "Relie ton compte Steam depuis ton profil pour importer tes jeux d’un coup." },
  { title: "Jeux en commun", keys: ["commun", "suggestion", "quel jeu"], href: "/bibliotheque/suggestions", link: "Voir les jeux communs",
    answer: "Choisis les participants : tu vois les jeux que vous avez tous, dans l’ordre de vos goûts. Tu peux aussi me demander « à quoi on joue avec Paul ? »." },
  { title: "Liste d’envies", keys: ["wishlist", "envie", "acheter un jeu", "promo", "prix"], href: "/wishlist", link: "Ouvrir la liste d’envies",
    answer: "Garde les jeux que le groupe veut acheter et suis leur prix." },
  { title: "Jeux gratuits", keys: ["gratuit"], href: "/jeux-gratuits", link: "Voir les jeux gratuits", open: (community) => community.freeGamesEnabled,
    answer: "Les jeux offerts en ce moment par les boutiques, avec leur date de fin." },
  { title: "Cartes et boosters", keys: ["carte", "booster", "album", "collection", "atelier", "doublon"], href: "/cartes", link: "Ouvrir les cartes", open: isTcgEnabled,
    answer: "Ouvre tes boosters, range tes cartes dans l’album et utilise tes doublons à l’atelier." },
  // Le lien mène aux cartes, pas à `/cartes/echanges` : la page des échanges arrive avec une autre PR (#1042).
  { title: "Échanger des cartes", keys: ["echang", "troc", "echanger des", "echanger mes", "echanger une", "echange de carte", "echange des carte"], href: "/cartes", link: "Ouvrir les cartes", open: () => cardTradesOpen(),
    answer: "Dans Cartes, ouvre l’onglet Échanges : avec un ami, tu échanges un de tes doublons contre une de ses cartes de même rareté." },
  { title: "Missions", keys: ["mission", "coffre", "objectif"], href: "/missions", link: "Voir les missions", open: isMissionsEnabled,
    answer: "Des petits objectifs qui se remplissent en jouant. Une mission terminée se récupère sur sa page." },
  { title: "Boutique", keys: ["boutique", "depenser", "cosmetique", "banniere", "titre", "aura", "effet"], href: "/profil/boutique", link: "Ouvrir la boutique",
    answer: "Dépense tes XP pour personnaliser ton profil. Rien ne s’achète avec de l’argent." },
  { title: "Apparence du site", keys: ["mode sombre", "mode clair", "apparence", "theme", "sombre", "couleur"], href: "/apparence", link: "Régler l’apparence", open: () => isNewDesignEnabled(),
    answer: "Choisis le mode clair ou sombre et ta couleur." },
  { title: "Potes", keys: ["pote", "ami", "membre"], href: "/potes", link: "Voir les potes",
    answer: "Retrouve les autres membres, leurs jeux et leurs dispos." },
  { title: "Familles", keys: ["famille", "equipe"], href: "/equipes", link: "Voir les familles", open: (community) => community.communityTeamsEnabled,
    answer: "Crée une famille autour d’un jeu ou rejoins-en une qui recrute." },
  { title: "Trouver des joueurs", keys: ["trouver des joueurs", "chercher des joueurs", "annonce", "partenaire", "recrut"], href: "/joueurs", link: "Voir les annonces", open: (community) => community.playerClassifiedsEnabled,
    answer: "Publie une annonce pour un jeu ou réponds à celle d’un autre membre." },
  { title: "The Tower", keys: ["tower", "defi", "etage", "tour"], href: "/tower", link: "Ouvrir The Tower", open: (community) => community.towerChallengesEnabled && process.env.TOWER_CHALLENGES_ENABLED === "true",
    answer: "Relève un défi, envoie ta preuve et monte d’un étage quand elle est validée." },
  { title: "XP, niveaux et classement", keys: ["xp", "niveau", "classement", "badge", "gagner des points", "rang"], href: "/classement", link: "Voir le classement",
    answer: "Tu gagnes de l’XP en jouant, en votant et en créant des soirées. Elle fait monter ton niveau." },
  { title: "Notifications", keys: ["notif", "message prive", "ping", "rappel"], href: "/profil/parametres", link: "Régler mes notifications",
    answer: "Choisis dans tes réglages ce qui t’est envoyé sur Discord." },
  { title: "Centre de notifications", keys: ["mes notifications", "voir les notifications"], href: "/notifications", link: "Voir mes notifications", open: isNotificationCenterEnabled,
    answer: "Tout ce qui te concerne est gardé au même endroit." },
  { title: "Ton profil", keys: ["profil", "pseudo", "avatar", "photo"], href: "/profil", link: "Ouvrir mon profil",
    answer: "Ton pseudo et ta photo viennent de Discord. Le reste se règle depuis ton profil." },
  { title: "Changer de serveur", keys: ["changer de serveur", "autre serveur", "serveur"], href: "/serveurs", link: "Choisir un serveur", open: () => isCommunityPickerEnabled(),
    answer: "Choisis le serveur Discord affiché. Chaque serveur a ses propres soirées." },
  { title: "Tes données et ton compte", keys: ["supprimer mon compte", "mon compte", "mes donnees", "exporter", "rgpd"], href: "/profil/compte", link: "Gérer mon compte", open: () => isAccountDeletionEnabled(),
    answer: "Tu peux télécharger tes données ou supprimer ton compte." },
  { title: "Guide de GameNight", keys: ["aide", "guide", "comment ca marche", "gamenight", "debut"], href: "/guide", link: "Lire le guide",
    answer: "Le guide présente les grandes fonctions en quelques lignes." },
];

/** Sujets ouverts qui répondent le mieux à la question : un seul en général, trois au plus à égalité, aucun si rien ne correspond. */
export function answerHelp(question: string, community: HelpCommunity): HelpAnswer[] {
  const text = ` ${normalizeText(question).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const asked = text.trim().split(" ");
  const scored = TOPICS.filter(({ open }) => !open || open(community)).map((topic) => ({
    topic,
    score: Math.max(...topic.keys.map((key) => {
      if (text.includes(` ${key}`)) return key.includes(" ") ? 3 : 2;
      return !key.includes(" ") && key.length >= 6 && asked.some((word) => isClose(word, key)) ? 1 : 0;
    })),
  }));
  const best = Math.max(...scored.map(({ score }) => score));
  if (best === 0) return [];
  return scored.filter(({ score }) => score === best).slice(0, 3).map(({ topic: { title, answer, href, link } }) => ({ title, answer, href, link }));
}
