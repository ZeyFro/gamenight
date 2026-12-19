// OBSOLÈTE (PR « claude-a/tower-catalogue-manuel ») : ces défis génériques, sans jeu précis, sont
// désactivés en base par la migration 20261204130000_tower_catalogue_manuel_disable_legacy. Conservé
// intact comme historique — remplacé pour les nouveaux imports par
// tower-team-challenge-manual-catalogue.ts (objectifs collectifs dans un jeu nommé).
export const TOWER_TEAM_STARTER_CHALLENGES = [
  {
    title: "Le comité des architectes douteux",
    instructions: "Dans un jeu coopératif ou un mode créatif, construisez ensemble un monument inutile mais présentable. Partagez une capture en jeu et laissez chaque participant lui donner un nom grandiose.",
    rewardFloors: 3,
  },
  {
    title: "La mission avec un plan trop ambitieux",
    instructions: "Terminez ensemble un objectif de jeu raisonnable en annonçant avant la partie un plan inutilement solennel. Partagez une capture du résultat et résumez le plan en une phrase.",
    rewardFloors: 3,
  },
  {
    title: "Le musée des décisions collectives",
    instructions: "Choisissez chacun un détail visible de votre partie commune et composez une mini-visite guidée de trois étapes. Publiez une capture du jeu et les trois commentaires, sans exposer de conversation privée.",
    rewardFloors: 2,
  },
  {
    title: "Le boss nommé par le conseil",
    instructions: "Après une partie commune, choisissez un obstacle ou un adversaire du jeu et inventez-lui un titre de boss final. Une capture du jeu et le titre suffisent ; ne ciblez aucun membre réel.",
    rewardFloors: 2,
  },
  {
    title: "La stratégie votée à main levée",
    instructions: "Avant un objectif de jeu sans enjeu réel, proposez deux stratégies et choisissez-en une à l'unanimité. Partagez une capture du résultat et les deux options en une phrase chacune.",
    rewardFloors: 3,
  },
  {
    title: "La photo de classe du jeu",
    instructions: "Réunissez les participants dans un écran ou un lieu du jeu pour une capture de groupe. Ajoutez une légende de photo de classe absurde ; aucune photo de vraie personne n'est nécessaire.",
    rewardFloors: 2,
  },
  {
    title: "Les experts du détail inutile",
    instructions: "Repérez ensemble un détail étrange dans le jeu, partagez une capture et rédigez un rapport d'enquête de deux phrases, comme si ce détail allait bouleverser la communauté scientifique.",
    rewardFloors: 2,
  },
  {
    title: "La cérémonie de la victoire modeste",
    instructions: "Enchaînez ensemble trois objectifs distincts au cours de la même partie, avec une contribution identifiable de chaque participant. Fournissez au moins deux captures montrant la progression et le résultat final, puis présentez la réussite comme une cérémonie officielle en résumant le rôle de chacun.",
    rewardFloors: 3,
  },
  {
    title: "Le salut de l’escouade",
    instructions: "Lancez une partie commune et réalisez une capture où tous les participants sont présents dans le même écran ou objectif. Ajoutez simplement le nom de la famille et une légende courte.",
    rewardFloors: 1,
  },
  {
    title: "Le mini-objectif collectif",
    instructions: "Choisissez ensemble un petit objectif réalisable en une partie courte, terminez-le puis partagez une capture du résultat. Une phrase suffit pour expliquer qui a fait quoi.",
    rewardFloors: 1,
  },
] as const satisfies ReadonlyArray<{ title: string; instructions: string; rewardFloors: number }>;
