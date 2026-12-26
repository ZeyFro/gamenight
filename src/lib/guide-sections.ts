import { isRoulettePlayerFilterEnabled } from "@/lib/roulette-draw";
import { isVoteVetoEnabled } from "@/lib/session-veto";
import { isTournamentScoresEnabled } from "@/lib/tournament-scores";
import { isSessionChroniclesEnabled } from "@/lib/session-chronicle-input";
import { isTournamentPredictionsEnabled } from "@/lib/tournament-prediction-rules";

export type GuideSection = { icon: string; title: string; lines: string[] };

/**
 * Le glossaire est toujours disponible dans le guide. « Jouer maintenant »
 * et les tournois restent derrière `GUIDE_V2_ENABLED`.
 */
const EXTRA_SECTIONS: GuideSection[] = [
  {
    icon: "🎮",
    title: "Jouer maintenant",
    lines: [
      "Lance une soirée spontanée : choisis un jeu et les potes à prévenir.",
      "Les autres rejoignent librement, sans invitation préalable.",
      "La soirée se termine seule au bout de sa durée (3 h maximum).",
    ],
  },
  {
    icon: "⚔️",
    title: "Tournois",
    lines: [
      "Crée un tournoi sur un jeu et invite tes potes.",
      "Le créateur lance le tournoi, puis saisit les résultats.",
      "Le résultat final est annoncé et rapporte de l'XP.",
    ],
  },
];

const VETO_LINE = "Un veto par soirée : les vetos sont anonymes (seul leur nombre est affiché) ; le jeu vetoé ne peut pas être retenu (sauf si c'est le dernier possible).";

const ROULETTE_VETO_LINE = "Roulette : tant que la soirée n'a pas eu lieu, chaque participant peut vetoer le jeu tiré une fois ; la roue relance sans lui.";
const ROULETTE_FILTER_LINE = "Roulette : seuls les jeux qui acceptent le nombre de joueurs sont tirés (sinon, tous les jeux).";
const GLOSSARY_SECTION: GuideSection = {
  icon: "📖",
  title: "Glossaire débutants",
  lines: [
    "Aggro : l’attention d’un ennemi. Prendre l’aggro, c’est devenir sa cible : préviens les potes si ça chauffe !",
    "Tank : le rôle qui encaisse et protège l’équipe. Reste près de lui quand les ennemis débarquent.",
    "GG : « Good game », ou « bien joué ». Un petit GG pour saluer la partie, même après une défaite.",
    "Carry : porter l’équipe vers la victoire grâce à une grosse performance. Pense à remercier les potes qui t’ont aidé !",
  ],
};

type Env = Record<string, string | undefined>;

/**
 * Une rubrique par nouveauté, montrée seulement quand ses interrupteurs sont allumés (mêmes conditions que la page).
 * L'environnement est lu par paramètre : la rubrique peut arriver avant ou après sa fonction dans `main`.
 */
export function featureSections(env: Env = process.env): GuideSection[] {
  const on = (...names: string[]) => names.every((name) => env[name] === "true");
  const v6 = on("V6_ENABLED", "NEW_DESIGN_ENABLED");
  const cards = on("TCG_ENABLED") && v6;
  const sections: (GuideSection | false)[] = [
    on("ASSISTANT_ENABLED") && { icon: "✨", title: "Assistant", lines: [
      "Écris ce que tu veux faire avec tes mots : « à quoi on joue à 4 ce soir ? », « soirée vendredi 21h avec Paul ».",
      "Sur le site, rien n’est créé tant que tu n’as pas appuyé sur le bouton de confirmation.",
    ] },
    cards && { icon: "🃏", title: "Cartes", lines: [
      "Ouvre tes boosters dans Cartes, puis complète ton album jeu par jeu.",
      "Une carte que tu n’as pas reste cachée.",
      "Dans l’atelier, recycle tes doublons en fragments pour fabriquer les cartes qui te manquent.",
      ...(on("CARD_TRADES_ENABLED", "POTES_FRIENDS_ENABLED") ? ["Échange avec tes amis : une carte contre une carte de même rareté."] : []),
      ...(on("CARD_EXTRAS_ENABLED") ? ["L’onglet « À venir » annonce les prochains jeux."] : []),
    ] },
    on("MISSIONS_ENABLED") && { icon: "🎯", title: "Missions", lines: [
      "Des petits objectifs chaque jour et chaque semaine. Une mission manquée ne te retire rien.",
    ] },
    on("SEASON_PASS_ENABLED") && v6 && { icon: "🎟️", title: "Pass de saison", lines: [
      "Gratuit. Tu avances avec ce que tu fais déjà : missions, soirées validées, étages de la Tour.",
      "Aucune série à tenir, aucune pénalité si tu t’absentes.",
    ] },
    on("SHOP_ROTATION_ENABLED") && { icon: "🛍️", title: "Boutique de la semaine", lines: [
      "Une sélection change chaque lundi. Tout s’achète avec ton XP, sans aucun argent réel.",
      ...(on("GRADE_SHELVES_ENABLED") ? ["Ton grade ouvre de nouveaux rayons. Ce que tu possèdes déjà reste à toi."] : []),
    ] },
    on("MINI_GAMES_ENABLED") && { icon: "🧠", title: "Mini-jeux", lines: [
      "Un quiz de 5 questions par jour, le même pour tout le serveur.",
      ...(on("TCG_ENABLED") ? ["Défie un pote en duel avec trois cartes de ta collection."] : []),
    ] },
    on("FACTION_WAR_ENABLED") && v6 && { icon: "🚩", title: "Guerre des factions", lines: [
      "Chaque mois, les familles s’affrontent avec les missions, soirées et étages de leurs membres.",
    ] },
    on("IDEA_BOX_ENABLED") && v6 && { icon: "💡", title: "Boîte à idées", lines: [
      "Propose une idée pour GameNight et soutiens celles des autres.",
    ] },
    on("YEAR_RECAP_ENABLED") && v6 && { icon: "📼", title: "Bilan de l’année", lines: [
      "Revois ton année carte par carte, puis celle du serveur.",
    ] },
    on("PROFILE_HIGHLIGHTS_ENABLED") && v6 && { icon: "🏅", title: "Trophées et statut", lines: [
      "Ta salle des trophées rassemble tes badges et récompenses de soirée.",
      "Écris un statut du moment : il disparaît tout seul après la durée choisie.",
    ] },
    on("FRIEND_CARD_ENABLED", "POTES_FRIENDS_ENABLED") && { icon: "🤝", title: "Carte d’amitié", lines: [
      "Sur la fiche d’un ami, une carte évolue avec les soirées que vous avez jouées ensemble.",
    ] },
    on("VOICE_PARTY_ENABLED", "VOICE_PRESENCE_ENABLED") && { icon: "🎙️", title: "Parties en vocal", lines: [
      "Après une soirée, les parties jouées en vocal s’affichent, seulement avec les membres qui ont donné leur accord.",
    ] },
  ];
  return sections.filter((section): section is GuideSection => section !== false);
}

export function guideSections(input: GuideSection[], env: Env = process.env): GuideSection[] {
  const soireesLines = [
    ...(process.env.SESSION_SERIES_CANCEL_ENABLED === "true" ? ["Pour une nouvelle série récurrente, son créateur peut annuler les occurrences futures depuis une soirée de la série, après confirmation. Les occurrences passées ou terminées restent conservées; les anciennes séries restent indépendantes."] : []),
    ...(isSessionChroniclesEnabled() ? ["Après une soirée terminée, son créateur peut écrire une chronique privée. Les invités actifs la retrouvent dans Lore du groupe → Chroniques. Son texte conserve la soirée malgré le nettoyage automatique ; effacer la chronique permet à nouveau ce nettoyage."] : []),
    ...(process.env.SESSION_PREPARATION_ENABLED === "true" ? ["Sur une soirée prévue, chaque participant confirme pour lui-même : installé, mis à jour, micro testé et lobby prêt. La checklist affiche la préparation collective."] : []),
    ...(isVoteVetoEnabled() ? [VETO_LINE, ROULETTE_VETO_LINE] : []),
    ...(isRoulettePlayerFilterEnabled() ? [ROULETTE_FILTER_LINE] : []),
  ];
  const base = soireesLines.length
    ? input.map((s) => (s.title === "Soirées" ? { ...s, lines: [...s.lines, ...soireesLines] } : s))
    : input;
  const withCalendar = process.env.CALENDAR_SUBSCRIPTIONS_ENABLED === "true"
    ? base.map((section) => section.title === "Calendrier" ? { ...section, lines: [...section.lines, "Crée un lien privé d’abonnement iCal pour les soirées à venir du serveur choisi. Ajoute-le par URL dans ton application calendrier. Tu peux renouveler ou révoquer le lien depuis le calendrier; garde-le secret, et pense au cache conservé par ton application."] } : section)
    : base;
  const withGlossary = [...withCalendar, ...featureSections(env), GLOSSARY_SECTION,
    ...(process.env.COMMUNITY_HIGHLIGHTS_ENABLED === "true" ? [{ icon: "🏆", title: "Exploits et fails", lines: ["Dans Profil → Lore du groupe → Exploits et fails, consulte les souvenirs du serveur. Seuls les administrateurs et propriétaires de la communauté peuvent les publier, les modifier ou les supprimer, avec une description et un lien HTTPS facultatif vers une image ou un clip."] }] : []),
  ];
  if (process.env.GUIDE_V2_ENABLED !== "true") return withGlossary;
  return [
    ...withGlossary,
    ...EXTRA_SECTIONS.map((s) =>
      s.title === "Tournois"
        ? { ...s, lines: [...s.lines,
          ...(isTournamentScoresEnabled() ? ["Tu peux ajouter le score du match (facultatif) : il s'affiche dans le bracket."] : []),
          ...(isTournamentPredictionsEnabled() ? ["Pronostique le champion avant le lancement, puis chaque match dont les deux joueurs sont connus avant son résultat. Un choix définitif par cible, sans mise ni gain d’XP."] : []),
        ] }
        : s
    ),
  ];
}
