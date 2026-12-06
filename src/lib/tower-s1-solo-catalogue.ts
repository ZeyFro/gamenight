// Catalogue Tower saison 1 — défis solo. Même format que les packs de départ (title, instructions, rewardFloors).
// Barème confirmé : facile +1, moyen +2, difficile +3 étages. Limites d'import : titre 120, consigne 1500 caractères.
//
// Retrait (04/12/2026, retour Maxime) : « La création de A à Z » — « Conçois une création originale (skin, build,
// personnage, parcours ou histoire illustrée) dans un jeu » — est exactement le défi flou dénoncé : valable dans
// n'importe quel jeu, même gratuit, sans lien avec une mécanique précise ; personne ne sait quoi prouver, tout le
// monde vote « oui ». Retiré de la liste active (jamais réimporté par /tower-admin importer) ; les défis déjà
// attribués avant ce retrait restent inchangés en base (historique conservé, rien n'est supprimé). Voir
// tower-challenge-genre-catalogue.ts pour le remplacement par genre (générique dans l'attribution, concret dans
// l'objectif et la preuve).
//
// OBSOLÈTE (PR « claude-a/tower-catalogue-manuel ») : défis génériques sans jeu précis, désactivés en base par
// la migration 20261204130000_tower_catalogue_manuel_disable_legacy. Remplacé par tower-challenge-manual-catalogue.ts.
export const TOWER_S1_SOLO_CHALLENGES = [
  {
    title: "Une cabane avant la nuit",
    instructions:
      "Dans Minecraft (ou un jeu de construction gratuit), bâtis un abri minimal avant la tombée de la nuit en jeu. Partage une capture de l’abri terminé avec une phrase sur son décor. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Le premier matin de la saison",
    instructions:
      "Lance un jeu de ton choix et partage une capture de ton écran de départ avec une résolution pour la saison en une phrase. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Une récolte tranquille",
    instructions:
      "Dans un jeu de survie ou de ferme, récolte cinq ressources identiques. Partage une capture de l’inventaire et nomme ce que tu comptes en faire. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Le décor du jour",
    instructions:
      "Choisis le plus beau décor que tu croises pendant une partie, partage une capture et décris-le en une phrase. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "L’équipement dépareillé",
    instructions:
      "Équipe ton personnage avec une tenue ou un équipement volontairement bancal. Partage une capture et donne un nom à ce style. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Trois minutes d’exploration",
    instructions:
      "Explore une zone inconnue de ton jeu pendant trois minutes. Partage une capture de ce que tu y as trouvé de plus étonnant. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Le point de vue du jour",
    instructions:
      "Trouve un point haut ou un angle de vue sympathique dans un jeu. Partage la capture et indique l’endroit en une phrase. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Le premier niveau, vraiment",
    instructions:
      "Lance un jeu que tu n’as pas ouvert depuis longtemps et termine son premier niveau ou sa première mission. Partage une capture de l’écran de fin. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Un succès sans prétention",
    instructions:
      "Débloque un succès ou une réussite simple dans le jeu de ton choix. Partage une capture et dis pourquoi il t’a fait sourire. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "La playlist de la partie",
    instructions:
      "Joue une partie avec une musique du jeu ou une ambiance sonore que tu aimes. Partage une capture et cite le morceau ou l’ambiance. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "L’animal du village",
    instructions:
      "Dans un jeu où l’on croise des animaux ou des créatures, trouve la plus sympathique. Partage une capture et donne-lui un prénom. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Le coffre du débutant",
    instructions:
      "Ouvre un coffre, une caisse ou une récompense dans un jeu et partage une capture du contenu. Commente en une phrase si tu as de la chance. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Un screen de qualité",
    instructions:
      "Prends une capture en jeu soignée (cadrage, lumière, ambiance) et partage-la avec un titre d’œuvre d’art. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Quatre blocs, un monument",
    instructions:
      "Dans un jeu de construction, assemble un petit monument de quatre éléments au minimum. Partage une capture et son titre officiel. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Le raccourci que tu connais",
    instructions:
      "Partage une capture d’un raccourci, d’une astuce ou d’un réglage utile dans un jeu, avec une explication en deux phrases pour les autres joueurs. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Une partie pour le plaisir",
    instructions:
      "Joue une partie complète d’un jeu court et accessible, sans chercher à gagner. Partage une capture du résultat et ton meilleur moment en une phrase. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Le recoin secret",
    instructions:
      "Trouve un recoin, un passage ou un objet caché dans un jeu. Partage une capture et indique comment tu l’as repéré, sans spoiler le scénario. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "La découverte du dimanche",
    instructions:
      "Teste un mode de jeu que tu n’avais encore jamais essayé dans un jeu que tu possèdes. Partage une capture et ton avis en une phrase. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Le sac à dos honnête",
    instructions:
      "Partage une capture de ton inventaire ou de ton équipement actuel et décris en une phrase l’objet le plus inutile qu’il contient. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "Le premier pas hors des sentiers",
    instructions:
      "Quitte le chemin principal d’un jeu et trouve quelque chose d’intéressant à l’écart. Partage une capture et raconte-le en une phrase. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 1,
  },
  {
    title: "La ferme automatique minimaliste",
    instructions:
      "Dans Minecraft ou un jeu équivalent, construis un dispositif simple qui produit une ressource sans intervention. Fournis une capture du dispositif et de la ressource obtenue, avec une courte explication. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Une nuit de survie",
    instructions:
      "Survis une nuit complète en jeu dans un jeu de survie, sans perdre ton équipement principal. Partage une capture au lever du jour et un bilan en deux phrases. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le village habité",
    instructions:
      "Dans un jeu de construction ou de gestion, aménage une zone avec au moins trois bâtiments utiles différents. Partage deux captures et un plan en une phrase. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Dix minutes de speedrun du coin",
    instructions:
      "Fixe-toi un objectif court dans un jeu, annonce-le, puis réalise-le en moins de dix minutes. Partage une capture du chronomètre ou de l’écran final et ta méthode. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le duel amical contre l’IA",
    instructions:
      "Gagne une partie contre l’ordinateur dans un jeu compétitif à difficulté moyenne. Partage une capture du résultat et la clé de ta victoire. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Un classement à ta portée",
    instructions:
      "Joue trois parties d’un jeu compétitif et partage une capture montrant ton résultat de la dernière. Explique en deux phrases ce que tu as appris. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le mode inconnu, version sérieuse",
    instructions:
      "Termine une partie complète dans un mode que tu n’avais jamais joué. Fournis une capture du résultat et ce que tu referais différemment. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "La construction thématique",
    instructions:
      "Bâtis une construction qui respecte un thème imposé par toi (château, phare, usine…) avec au moins vingt éléments. Partage deux captures et le thème annoncé avant de commencer. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le tutoriel que personne ne lit",
    instructions:
      "Réalise un objectif de jeu en suivant une méthode d’un guide ou d’une vidéo publique. Partage une capture du résultat et la source utilisée. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le défi sans carte",
    instructions:
      "Atteins un lieu de ton jeu sans utiliser la carte ni le GPS intégré. Partage une capture du départ, une de l’arrivée et ta technique d’orientation. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le jeu coopératif en solo",
    instructions:
      "Termine un niveau ou une mission d’un jeu coopératif en jouant seul ou avec des bots. Partage une capture de l’écran de réussite et ton astuce. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Deux heures, une histoire",
    instructions:
      "Pendant une partie de deux heures environ, vis une aventure de ton choix et raconte-la en cinq phrases avec deux captures datées de l’écran. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le collectionneur du soir",
    instructions:
      "Rassemble une collection de cinq objets, créatures ou trophées thématiques dans un jeu. Partage une capture de la collection et son fil conducteur. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "L’architecte du minimalisme",
    instructions:
      "Construis ou aménage une base avec un nombre limité de blocs ou d’objets (dix au maximum). Partage une capture et liste ta contrainte. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "La route la plus longue",
    instructions:
      "Parcours à pied, en monture ou en véhicule la plus grande distance possible en une partie. Partage une capture de départ et d’arrivée et estime la distance. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Une défaite instructive",
    instructions:
      "Rate un objectif, analyse ce qui s’est passé, puis réussis-le. Partage deux captures (échec et réussite) et le changement décisif. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "La recette inventée",
    instructions:
      "Dans un jeu de cuisine, de craft ou d’alchimie, crée une combinaison que tu n’avais jamais essayée. Partage une capture du résultat et sa recette. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le tour du propriétaire",
    instructions:
      "Réalise une visite guidée de ta base ou de ton personnage en trois captures légendées, sans dévoiler d’information personnelle. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le défi des trois ennemis",
    instructions:
      "Bats trois types d’ennemis différents dans une même partie. Partage une capture de chacun ou une capture de ton journal d’exploits. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le tutoriel inversé",
    instructions:
      "Explique en trois étapes illustrées (captures de jeu) une technique que tu maîtrises, comme si tu l’enseignais à un débutant. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Une partie d’avance",
    instructions:
      "Prépare un plan de partie (build, route, stratégie) avant de lancer ton jeu, annonce-le dans le salon Défis, puis joue-le. Partage une capture du résultat. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "La mission sans mourir",
    instructions:
      "Termine une mission ou un niveau d’un jeu sans mourir ni utiliser de rechargement de sauvegarde. Partage une capture de l’écran de fin. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le jeu gratuit à découvrir",
    instructions:
      "Installe un jeu gratuit que tu n’as jamais joué, joue une heure environ et partage une capture ainsi qu’un avis honnête en deux phrases. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Le pas de côté",
    instructions:
      "Remplace ta méthode habituelle dans un jeu (arme, classe, véhicule) par une autre et accomplis un objectif. Partage une capture et la comparaison. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "Défi de précision",
    instructions:
      "Réussis un tir, un saut ou une manœuvre exigeante en moins de cinq essais. Partage une capture de la réussite et le nombre d’essais. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 2,
  },
  {
    title: "La grande construction",
    instructions:
      "Dans Minecraft ou un jeu de construction gratuit, bâtis une œuvre de grande taille (au moins cent éléments) avec un thème annoncé avant de commencer. Fournis trois captures montrant l’avancement et le résultat final, plus un récit en trois phrases. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "Le marathon de l’exploration",
    instructions:
      "Explore au moins cinq zones distinctes d’un jeu en une même partie. Partage une capture par zone et un carnet de bord en cinq phrases. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "La victoire en difficile",
    instructions:
      "Termine un niveau ou un combat marquant à une difficulté supérieure à celle que tu choisis d’habitude. Partage une capture de l’écran de réglage et de la victoire, puis explique ta préparation. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "Le défi sans dégâts",
    instructions:
      "Termine une mission ou un boss sans subir de dégât, ou avec un seul coup encaissé. Partage une capture de l’écran de réussite et décris ta méthode en trois phrases. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "La série invaincue",
    instructions:
      "Enchaîne trois victoires de suite dans un jeu compétitif à niveau équivalent. Partage une capture de chaque résultat et un bilan tactique en deux phrases. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "Le projet de mini-jeu",
    instructions:
      "Crée un parcours, une carte ou un mini-jeu dans un éditeur de niveaux gratuit ou un mode créatif. Partage trois captures et les règles en cinq phrases. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "La partie sans HUD",
    instructions:
      "Joue une partie complète avec l’interface de jeu masquée ou réduite et termine un objectif. Partage une capture avant et après, plus un bilan en trois phrases. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "Le trio d’objectifs",
    instructions:
      "Accomplis trois objectifs de natures différentes (combat, exploration, construction) dans le même jeu. Partage une capture par objectif et leur lien en une phrase. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "L’expédition longue durée",
    instructions:
      "Planifie et mène une expédition de plus de trente minutes en jeu avec un objectif clair annoncé avant le départ. Partage trois jalons capturés et le résultat. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "Le défi du jeu oublié",
    instructions:
      "Rejoue à un jeu de ta bibliothèque lancé il y a plus d’un an et termine un objectif complet. Partage deux captures et ce qui a changé depuis. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "Le plan de secours",
    instructions:
      "Prépare deux stratégies différentes pour un même objectif de jeu, teste la première, puis si elle échoue utilise la seconde pour réussir. Partage une capture de chaque tentative et explique en trois phrases ce qui a changé entre les deux. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "Le guide du jeu pour les nouveaux",
    instructions:
      "Rédige un mini-guide en cinq étapes illustré de captures pour aider un joueur à débuter dans un jeu que tu connais bien. Il doit rester sobre et sans spoilers majeurs. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "Le challenge sans arme principale",
    instructions:
      "Termine un niveau complexe sans utiliser l’arme, la classe ou la technique que tu emploies d’habitude. Partage une capture et une analyse en trois phrases. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "Le jeu compétitif en progression",
    instructions:
      "Améliore une statistique mesurable (rang, score, temps) dans un jeu compétitif lors de la même partie. Partage une capture avant et une après avec la différence. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
  {
    title: "La nuit de l’inattendu",
    instructions:
      "Pendant une partie, accepte trois détours imprévus au lieu de suivre ton plan initial. Partage une capture par détour et raconte l’aventure en cinq phrases. Preuve postérieure à l’attribution, jamais réutilisée d’un autre défi. Aucun achat requis : un jeu gratuit convient.",
    rewardFloors: 3,
  },
] as const satisfies ReadonlyArray<{ title: string; instructions: string; rewardFloors: number }>;
