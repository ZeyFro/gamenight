import { isRoulettePlayerFilterEnabled } from "@/lib/roulette-draw";
import { isVoteVetoEnabled } from "@/lib/session-veto";
import { isTournamentScoresEnabled } from "@/lib/tournament-scores";
import { isSessionChroniclesEnabled } from "@/lib/session-chronicle-input";
import { isTournamentPredictionsEnabled } from "@/lib/tournament-prediction-rules";

export type GuideSection = { icon: string; title: string; lines: string[] };

/** Ordre du guide : ce qu’on veut faire, du plus courant au plus rare. */
const ORDER = [
  "Organiser une soirée", "Trouver à quoi jouer", "Dire quand je suis dispo", "Demander à l’assistant", "Jouer tout de suite", "Monter un tournoi",
  "Gagner des cartes", "Gagner de l’XP et des badges", "Dépenser mon XP", "Jouer entre deux soirées", "Soigner mon profil", "Être prévenu",
  "Proposer une idée", "Revoir les souvenirs du serveur", "Parler comme les joueurs",
];

/**
 * « Jouer maintenant » et les tournois restent derrière `GUIDE_V2_ENABLED`.
 */
const EXTRA_SECTIONS: GuideSection[] = [
  {
    icon: "⚡",
    title: "Jouer tout de suite",
    lines: ["Lance une partie spontanée : choisis le jeu et les potes à prévenir. Ils rejoignent sans invitation ; elle se ferme seule (3 h maximum)."],
  },
  {
    icon: "⚔️",
    title: "Monter un tournoi",
    lines: ["Crée un tournoi sur un jeu, invite tes potes, lance-le puis saisis les résultats. Le résultat final est annoncé et rapporte de l’XP."],
  },
];

const VETO_LINE = "Un veto par soirée : les vetos sont anonymes (seul leur nombre est affiché) ; le jeu vetoé ne peut pas être retenu (sauf si c'est le dernier possible).";

const ROULETTE_VETO_LINE = "Roulette : tant que la soirée n'a pas eu lieu, chaque participant peut vetoer le jeu tiré une fois ; la roue relance sans lui.";
const ROULETTE_FILTER_LINE = "Roulette : seuls les jeux qui acceptent le nombre de joueurs sont tirés (sinon, tous les jeux).";
const GLOSSARY_SECTION: GuideSection = {
  icon: "📖",
  title: "Parler comme les joueurs",
  lines: [
    "Aggro : l’attention d’un ennemi, sa cible du moment.",
    "Tank : le rôle qui encaisse et protège l’équipe.",
    "GG : « bien joué », à dire même après une défaite.",
    "Carry : porter l’équipe vers la victoire.",
  ],
};

type Env = Record<string, string | undefined>;

/**
 * Les nouveautés, montrées seulement quand leurs interrupteurs sont allumés (mêmes conditions que la page).
 * L'environnement est lu par paramètre : la rubrique peut arriver avant ou après sa fonction dans `main`.
 * Deux entrées de même titre sont réunies en une rubrique par `guideSections`.
 */
export function featureSections(env: Env = process.env): GuideSection[] {
  const on = (...names: string[]) => names.every((name) => env[name] === "true");
  const v6 = on("V6_ENABLED", "NEW_DESIGN_ENABLED");
  const section = (shown: boolean, icon: string, title: string, ...lines: string[]): GuideSection | false => shown && { icon, title, lines };
  const sections = [
    section(on("ASSISTANT_ENABLED"), "✨", "Demander à l’assistant",
      "Écris par exemple « soirée vendredi 21h avec Paul ». Sur le site, rien n’est créé sans ta confirmation."),
    section(on("TCG_ENABLED") && v6, "🃏", "Gagner des cartes",
      "Ouvre tes boosters dans Cartes et complète ton album. Une carte que tu n’as pas reste cachée.",
      "Dans l’atelier, recycle tes doublons pour fabriquer les cartes qui manquent.",
      ...(on("CARD_TRADES_ENABLED", "POTES_FRIENDS_ENABLED") ? ["Échange avec tes amis, à rareté égale."] : []),
      ...(on("CARD_EXTRAS_ENABLED") ? ["L’onglet « À venir » annonce les prochains jeux."] : [])),
    section(on("MISSIONS_ENABLED"), "🎯", "Gagner de l’XP et des badges",
      "Des missions chaque jour et chaque semaine ; en manquer une ne retire rien."),
    section(on("SEASON_PASS_ENABLED") && v6, "🎟️", "Gagner de l’XP et des badges",
      "Le pass de saison, gratuit, avance avec tes missions, soirées validées et étages de la Tour."),
    section(on("FACTION_WAR_ENABLED") && v6, "🚩", "Gagner de l’XP et des badges",
      "Guerre des factions : chaque mois, les familles s’affrontent avec ce que font leurs membres."),
    section(on("SHOP_ROTATION_ENABLED"), "🛍️", "Dépenser mon XP",
      "La boutique de la semaine change chaque lundi : tout s’achète avec ton XP, sans argent réel.",
      ...(on("GRADE_SHELVES_ENABLED") ? ["Ton grade ouvre de nouveaux rayons."] : [])),
    section(on("MINI_GAMES_ENABLED"), "🧠", "Jouer entre deux soirées",
      "Un quiz de 5 questions par jour, le même pour tout le serveur.",
      ...(on("TCG_ENABLED") ? ["Défie un pote en duel avec trois de tes cartes."] : [])),
    section(on("PROFILE_HIGHLIGHTS_ENABLED") && v6, "🏅", "Soigner mon profil",
      "La salle des trophées réunit badges et récompenses ; un statut du moment s’efface tout seul."),
    section(on("FRIEND_CARD_ENABLED", "POTES_FRIENDS_ENABLED"), "🤝", "Soigner mon profil",
      "Sur la fiche d’un ami, votre carte d’amitié évolue avec vos soirées communes."),
    section(on("YEAR_RECAP_ENABLED") && v6, "📼", "Soigner mon profil",
      "Revois ton année carte par carte, puis celle du serveur."),
    section(on("IDEA_BOX_ENABLED") && v6, "💡", "Proposer une idée",
      "Propose une idée pour GameNight et soutiens celles des autres."),
    section(on("VOICE_PARTY_ENABLED", "VOICE_PRESENCE_ENABLED"), "🎙️", "Organiser une soirée",
      "Après une soirée, les parties jouées en vocal s’affichent, avec les seuls membres d’accord."),
  ];
  return sections.filter((s): s is GuideSection => s !== false);
}

/** Réunit les rubriques de même titre puis les range selon `ORDER`. */
function byIntent(sections: GuideSection[]): GuideSection[] {
  const merged = new Map<string, GuideSection>();
  for (const s of sections) {
    const known = merged.get(s.title);
    merged.set(s.title, known ? { ...known, lines: [...known.lines, ...s.lines] } : s);
  }
  return [...merged.values()].sort((x, y) => ORDER.indexOf(x.title) - ORDER.indexOf(y.title));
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
    ? input.map((s) => (s.title === "Organiser une soirée" ? { ...s, lines: [...s.lines, ...soireesLines] } : s))
    : input;
  const withCalendar = process.env.CALENDAR_SUBSCRIPTIONS_ENABLED === "true"
    ? base.map((section) => section.title === "Dire quand je suis dispo" ? { ...section, lines: [...section.lines, "Crée un lien privé d’abonnement iCal pour les soirées à venir du serveur choisi. Ajoute-le par URL dans ton application calendrier. Tu peux renouveler ou révoquer le lien depuis le calendrier; garde-le secret, et pense au cache conservé par ton application."] } : section)
    : base;
  const withGlossary = [...withCalendar, ...featureSections(env), GLOSSARY_SECTION,
    ...(process.env.COMMUNITY_HIGHLIGHTS_ENABLED === "true" ? [{ icon: "🏆", title: "Revoir les souvenirs du serveur", lines: ["Profil → Lore du groupe → Exploits et fails. Seuls les administrateurs et propriétaires de la communauté peuvent les publier, les modifier ou les supprimer."] }] : []),
  ];
  if (process.env.GUIDE_V2_ENABLED !== "true") return byIntent(withGlossary);
  return byIntent([
    ...withGlossary,
    ...EXTRA_SECTIONS.map((s) =>
      s.title === "Monter un tournoi"
        ? { ...s, lines: [...s.lines,
          ...(isTournamentScoresEnabled() ? ["Tu peux ajouter le score du match (facultatif) : il s'affiche dans le bracket."] : []),
          ...(isTournamentPredictionsEnabled() ? ["Pronostique le champion avant le lancement, puis chaque match dont les deux joueurs sont connus avant son résultat. Un choix définitif par cible, sans mise ni gain d’XP."] : []),
        ] }
        : s
    ),
  ]);
}
