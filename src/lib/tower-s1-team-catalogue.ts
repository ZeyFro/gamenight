// Catalogue Tower saison 1 — défis d’équipe. Même format que les packs de départ (title, instructions, rewardFloors).
// Barème confirmé : facile +1, moyen +2, difficile +3 étages. Limites d'import : titre 120, consigne 1500 caractères.
// OBSOLÈTE (PR « claude-a/tower-catalogue-manuel ») : défis génériques sans jeu précis, désactivés en base par
// la migration 20261204130000_tower_catalogue_manuel_disable_legacy. Remplacé par tower-team-challenge-manual-catalogue.ts.
export const TOWER_S1_TEAM_CHALLENGES = [
  {
    title: "La photo de famille en pleine action",
    instructions:
      "Réunissez tous les participants sur une même capture pendant une partie, avec une légende choisie ensemble. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Le rituel d’avant-partie",
    instructions:
      "Instaurez un rituel court de trois secondes avant de lancer une partie, partagez une capture et décrivez le rituel. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Un point de ralliement",
    instructions:
      "Choisissez un lieu du jeu comme point de ralliement et retrouvez-vous-y tous ensemble. Partagez une capture du groupe sur place. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Le nom de l’escouade du jour",
    instructions:
      "Jouez une partie ensemble et choisissez un nom d’escouade collectif pour la partie. Partagez une capture et le nom retenu. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "La partie courte à plusieurs",
    instructions:
      "Terminez ensemble une partie courte dans le jeu de votre choix. Partagez une capture du résultat et un mot de chaque participant. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "La découverte à deux voix",
    instructions:
      "Testez ensemble un mode de jeu inconnu de tous. Partagez une capture et l’avis de chacun en une phrase. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "La ville construite à plusieurs",
    instructions:
      "Dans Minecraft ou un jeu de construction gratuit, bâtissez ensemble un petit quartier où chacun construit au moins un bâtiment. Partagez une capture d’ensemble et la répartition des rôles. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "La mission coopérative de la soirée",
    instructions:
      "Terminez ensemble une mission coopérative d’au moins quinze minutes. Partagez une capture de l’écran de fin et le rôle de chaque participant. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le match amical",
    instructions:
      "Organisez un match amical équilibré entre membres de la famille, dans un jeu compétitif. Partagez une capture du score et un moment fort. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le relais des ressources",
    instructions:
      "Dans un jeu de survie, chaque membre récolte une ressource différente pour fabriquer un objet commun. Partagez une capture de l’objet fabriqué et du rôle de chacun. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "L’exposition de la famille",
    instructions:
      "Chaque membre présente une capture de jeu qu’il juge marquante ; compilez les captures avec un titre d’exposition. Aucun contenu privé n’est demandé. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "La stratégie improvisée",
    instructions:
      "Lancez une partie sans plan, puis expliquez en deux phrases comment vous vous êtes coordonnés. Partagez une capture du résultat. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le tournoi express",
    instructions:
      "Organisez un mini-tournoi interne de trois manches maximum. Partagez une capture du classement final et un mot sur chaque manche. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le jeu d’un autre",
    instructions:
      "Chaque membre propose un jeu, vous en jouez un ensemble après tirage au sort. Partagez une capture et la liste des propositions. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le monument commémoratif",
    instructions:
      "Construisez un monument qui célèbre un moment de votre famille. Partagez une capture et l’histoire derrière en deux phrases. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le gros chantier collectif",
    instructions:
      "Construisez ensemble une réalisation d’au moins deux cents éléments avec un plan annoncé avant de commencer. Partagez trois captures de la progression et le résultat final, plus la contribution de chaque membre. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "L’expédition de famille",
    instructions:
      "Menez une expédition coopérative de trente minutes avec un objectif clair. Partagez trois captures jalons et le bilan de chaque membre en une phrase. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "La victoire en difficulté haute",
    instructions:
      "Terminez ensemble un objectif coopératif à difficulté supérieure à votre habitude. Partagez les captures de réglage et de réussite, plus un bilan tactique. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "La série de famille",
    instructions:
      "Enchaînez trois victoires ou trois objectifs réussis ensemble dans la même soirée. Partagez une capture par réussite et le rôle de chacun. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "Le projet créatif commun",
    instructions:
      "Créez ensemble un parcours, une carte ou une histoire illustrée dans un jeu avec éditeur gratuit. Partagez trois captures, les règles et qui a fait quoi. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
] as const satisfies ReadonlyArray<{ title: string; instructions: string; rewardFloors: number }>;
