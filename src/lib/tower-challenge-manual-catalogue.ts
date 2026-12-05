// Catalogue manuel de défis Tower SOLO (PR « claude-a/tower-catalogue-manuel »).
//
// Remplace, pour les nouveaux imports, l'ancien catalogue générique et poétique
// (tower-challenge-starter-catalogue.ts, tower-s1-solo-catalogue.ts, tower-variety-catalogue.ts :
// désactivés par la migration 20261204130000_tower_catalogue_manuel_disable_legacy). Chaque défi
// nomme un vrai jeu, un objectif chiffré et une preuve sans ambiguïté — aucun texte poétique.
//
// Format (garde : tower-challenge-manual-catalogue.test.ts) :
//   game          nom exact du jeu, résolu en `gameId` à l'IMPORT (jamais de cuid en dur ici :
//                 les identifiants ne sont pas stables entre environnements).
//   title         action à l'impératif, ≤ 60 caractères.
//   objective     une phrase avec un nombre (ou le nom d'un succès précis).
//   proof         "Validation automatique via Steam" OU une phrase "Poste une capture …".
//   rewardFloors  nombre d'étages (1 = facile, 2 = moyen, 3 = difficile dans ce catalogue).
export type TowerManualChallengeEntry = {
  game: string;
  title: string;
  objective: string;
  proof: string;
  rewardFloors: number;
};

export const TOWER_MANUAL_CHALLENGES: readonly TowerManualChallengeEntry[] = [
  // Counter-Strike 2
  { game: "Counter-Strike 2", title: "Gagne une partie en Deathmatch", objective: "Termine en tête du classement d'au moins 1 partie en mode Deathmatch.", proof: "Poste une capture de l'écran de fin de partie montrant le classement.", rewardFloors: 1 },
  { game: "Counter-Strike 2", title: "Fais 25 éliminations en un Deathmatch", objective: "Réalise au moins 25 éliminations en une seule partie de Deathmatch.", proof: "Poste une capture de l'écran de fin de partie montrant le score.", rewardFloors: 2 },
  { game: "Counter-Strike 2", title: "Gagne une partie en mode Compétitif", objective: "Remporte une partie en mode Compétitif (premier à 13 rounds).", proof: "Poste une capture de l'écran de fin de partie montrant la victoire.", rewardFloors: 3 },

  // Deadlock
  { game: "Deadlock", title: "Joue 45 minutes à Deadlock", objective: "Passe au moins 45 minutes en partie sur Deadlock au cours d'une même session.", proof: "Poste une capture de l'écran de fin de partie montrant la durée.", rewardFloors: 1 },
  { game: "Deadlock", title: "Termine une partie Deadlock avec 10 éliminations", objective: "Termine une partie avec au moins 10 éliminations.", proof: "Poste une capture du tableau des scores en fin de partie.", rewardFloors: 2 },
  { game: "Deadlock", title: "Gagne une partie en jouant un héros de soin", objective: "Remporte au moins 1 partie en jouant du début à la fin un héros de soin/support.", proof: "Poste une capture de l'écran de victoire montrant le héros joué.", rewardFloors: 3 },

  // Apex Legends
  { game: "Apex Legends", title: "Termine une partie dans le top 10", objective: "Termine une partie en Battle Royale classée dans le top 10 des équipes.", proof: "Poste une capture de l'écran de fin de partie montrant le classement.", rewardFloors: 1 },
  { game: "Apex Legends", title: "Fais 5 éliminations en une partie", objective: "Réalise au moins 5 éliminations au cours d'une seule partie.", proof: "Poste une capture de l'écran de fin de partie montrant les statistiques de l'équipe.", rewardFloors: 2 },
  { game: "Apex Legends", title: "Remporte une partie (Champion)", objective: "Termine une partie en première place et obtiens le titre de Champion.", proof: "Poste une capture de l'écran « Champion de la partie ».", rewardFloors: 3 },

  // ARC Raiders
  { game: "ARC Raiders", title: "Termine une extraction réussie", objective: "Termine une mission en extrayant avec au moins 1 objet récupéré.", proof: "Poste une capture de l'écran de résumé de mission montrant l'extraction réussie.", rewardFloors: 1 },
  { game: "ARC Raiders", title: "Élimine 3 ennemis en une mission", objective: "Élimine au moins 3 ennemis au cours d'une seule mission.", proof: "Poste une capture de l'écran de résumé de mission montrant les éliminations.", rewardFloors: 2 },
  { game: "ARC Raiders", title: "Termine une mission en solo sans mourir", objective: "Termine au moins 1 mission entière en solo sans être mis hors combat.", proof: "Poste une capture de l'écran de résumé de mission montrant 0 mort.", rewardFloors: 3 },

  // Schedule I
  { game: "Schedule I", title: "Réalise ta première vente", objective: "Réalise au moins 1 vente à un client dans la boutique du jeu.", proof: "Poste une capture montrant la transaction et l'argent reçu.", rewardFloors: 1 },
  { game: "Schedule I", title: "Atteins 5000$ de revenus en une journée", objective: "Termine une journée en jeu avec au moins 5000$ de revenus cumulés.", proof: "Poste une capture du bilan ou du solde de fin de journée.", rewardFloors: 2 },
  { game: "Schedule I", title: "Emploie 2 employés en même temps", objective: "Recrute et emploie au moins 2 employés actifs simultanément dans ton entreprise.", proof: "Poste une capture de l'écran de gestion du personnel montrant les 2 employés.", rewardFloors: 3 },

  // 9 Kings
  { game: "9 Kings", title: "Termine la première vague", objective: "Survis à la vague 1 sans perdre ta couronne.", proof: "Poste une capture de l'écran de fin de vague.", rewardFloors: 1 },
  { game: "9 Kings", title: "Atteins la vague 10", objective: "Survis jusqu'à la vague 10 au cours d'une même partie.", proof: "Poste une capture de l'écran affichant le numéro de vague atteint.", rewardFloors: 2 },
  { game: "9 Kings", title: "Termine une partie en Roi victorieux", objective: "Remporte 1 partie complète (dernier royaume debout).", proof: "Poste une capture de l'écran de victoire.", rewardFloors: 3 },

  // Minecraft
  { game: "Minecraft", title: "Construis un abri avant la première nuit", objective: "Construis 1 abri fermé avant la fin du jour 1 d'une nouvelle partie.", proof: "Poste une capture de l'abri terminé.", rewardFloors: 1 },
  { game: "Minecraft", title: "Débloque le succès « Bringer of Death »", objective: "Fais apparaître et élimine 1 Wither (succès « Bringer of Death »).", proof: "Poste une capture du combat ou du message de mort du Wither.", rewardFloors: 2 },
  { game: "Minecraft", title: "Bats le Dragon de l'Ender", objective: "Élimine 1 fois le Dragon de l'Ender dans l'End.", proof: "Poste une capture de l'écran de fin ou de la mort du Dragon de l'Ender.", rewardFloors: 3 },

  // League of Legends
  { game: "League of Legends", title: "Gagne une partie en mode Normal", objective: "Remporte 1 partie en mode Normal (Faille de l'invocateur).", proof: "Poste une capture de l'écran de victoire.", rewardFloors: 1 },
  { game: "League of Legends", title: "Termine une partie LoL avec 10 éliminations", objective: "Termine une partie avec au moins 10 éliminations.", proof: "Poste une capture du tableau de score final.", rewardFloors: 2 },
  { game: "League of Legends", title: "Réalise un Pentakill", objective: "Réalise un Pentakill (5 éliminations consécutives sans mourir) au cours d'une partie.", proof: "Poste une capture du bandeau « Pentakill » affiché en jeu.", rewardFloors: 3 },

  // VALORANT
  { game: "VALORANT", title: "Gagne une partie en Non classé", objective: "Remporte 1 partie en mode Non classé.", proof: "Poste une capture de l'écran de victoire.", rewardFloors: 1 },
  { game: "VALORANT", title: "Réalise un Ace", objective: "Élimine les 5 adversaires d'un round à toi seul (Ace).", proof: "Poste une capture du bandeau « Ace » affiché en jeu.", rewardFloors: 2 },
  { game: "VALORANT", title: "Gagne une partie en Classé", objective: "Remporte 1 partie en mode Classé.", proof: "Poste une capture de l'écran de victoire en Classé.", rewardFloors: 3 },

  // Rocket League
  { game: "Rocket League", title: "Gagne un match amical", objective: "Remporte 1 match en mode Amical ou Non classé.", proof: "Poste une capture de l'écran de fin de match.", rewardFloors: 1 },
  { game: "Rocket League", title: "Marque un but aérien", objective: "Marque au moins 1 but en frappant la balle en plein vol (aerial).", proof: "Poste une capture du replay montrant le but aérien.", rewardFloors: 2 },
  { game: "Rocket League", title: "Gagne un match classé", objective: "Remporte un match en mode Classé (1c1, 2c2 ou 3c3).", proof: "Poste une capture de l'écran de victoire classé.", rewardFloors: 3 },

  // Fortnite
  { game: "Fortnite", title: "Termine une partie dans le top 25", objective: "Termine une partie Battle Royale classée parmi les 25 premiers.", proof: "Poste une capture de l'écran de fin de partie.", rewardFloors: 1 },
  { game: "Fortnite", title: "Élimine 5 adversaires en une partie", objective: "Réalise au moins 5 éliminations au cours d'une seule partie.", proof: "Poste une capture de l'écran de fin de partie montrant les éliminations.", rewardFloors: 2 },
  { game: "Fortnite", title: "Remporte une Victoire Royale", objective: "Termine en première place (Victoire Royale) d'une partie Battle Royale.", proof: "Poste une capture de l'écran « Victoire Royale ».", rewardFloors: 3 },

  // Among Us
  { game: "Among Us", title: "Termine toutes tes tâches en une partie", objective: "Termine 1 partie en ayant accompli 100% des tâches qui t'ont été assignées.", proof: "Poste une capture de l'écran de fin de partie montrant la victoire de l'équipe.", rewardFloors: 1 },
  { game: "Among Us", title: "Gagne une partie en tant qu'Imposteur", objective: "Remporte 1 partie en jouant le rôle d'Imposteur.", proof: "Poste une capture de l'écran de victoire des Imposteurs.", rewardFloors: 2 },
  { game: "Among Us", title: "Gagne 3 parties dans la même soirée", objective: "Remporte 3 parties, tout rôle confondu, au cours de la même soirée.", proof: "Poste une capture de chacun des 3 écrans de victoire.", rewardFloors: 3 },

  // Lethal Company
  { game: "Lethal Company", title: "Termine un contrat sans mourir", objective: "Termine 1 contrat en revenant au vaisseau vivant.", proof: "Poste une capture de l'écran de fin de contrat.", rewardFloors: 1 },
  { game: "Lethal Company", title: "Rapporte 1000 crédits de ferraille", objective: "Rapporte au vaisseau de la ferraille d'une valeur cumulée d'au moins 1000 crédits en un seul contrat.", proof: "Poste une capture de l'écran de décompte des crédits en fin de contrat.", rewardFloors: 2 },
  { game: "Lethal Company", title: "Survis à un contrat à risque élevé", objective: "Termine 1 contrat complet sur une lune de risque élevé, 0 perte dans l'équipe.", proof: "Poste une capture de l'écran de fin de contrat montrant l'équipe entière en vie.", rewardFloors: 3 },

  // Phasmophobia
  { game: "Phasmophobia", title: "Identifie correctement le fantôme", objective: "Identifie correctement le type de fantôme à la fin de 1 enquête.", proof: "Poste une capture de l'écran de résultat confirmant l'identification correcte.", rewardFloors: 1 },
  { game: "Phasmophobia", title: "Identifie correctement le fantôme 3 fois", objective: "Identifie correctement le type de fantôme à la fin de 3 enquêtes distinctes.", proof: "Poste une capture des 3 écrans de résultat confirmant l'identification correcte.", rewardFloors: 2 },
  { game: "Phasmophobia", title: "Termine une enquête en difficulté Cauchemar", objective: "Termine 1 enquête complète en difficulté Cauchemar en sortant vivant de la maison.", proof: "Poste une capture de l'écran de résultat en difficulté Cauchemar.", rewardFloors: 3 },

  // Valheim
  { game: "Valheim", title: "Construis ton premier abri", objective: "Construis 1 abri avec un lit et un feu de camp protégé de la pluie.", proof: "Poste une capture de l'abri terminé.", rewardFloors: 1 },
  { game: "Valheim", title: "Bats le premier boss, Eikthyr", objective: "Vaincs le boss Eikthyr.", proof: "Poste une capture de la victoire contre Eikthyr.", rewardFloors: 2 },
  { game: "Valheim", title: "Bats le deuxième boss, The Elder", objective: "Vaincs le deuxième boss du jeu, The Elder.", proof: "Poste une capture de la victoire contre The Elder.", rewardFloors: 3 },

  // Sea of Thieves
  { game: "Sea of Thieves", title: "Vends ton premier trésor", objective: "Vends au moins 1 trésor récupéré à un comptoir de commerce.", proof: "Poste une capture de la transaction de vente.", rewardFloors: 1 },
  { game: "Sea of Thieves", title: "Termine un Voyage complet", objective: "Termine 1 Voyage complet d'une Compagnie commerciale, de la carte au trésor vendu.", proof: "Poste une capture du journal de quête marqué comme terminé.", rewardFloors: 2 },
  { game: "Sea of Thieves", title: "Coule un navire ennemi", objective: "Coule au moins 1 navire d'un autre équipage au cours d'une session.", proof: "Poste une capture du navire ennemi en train de sombrer.", rewardFloors: 3 },

  // Overwatch 2
  { game: "Overwatch 2", title: "Gagne une partie en Escarmouche rapide", objective: "Remporte 1 partie en mode Escarmouche rapide.", proof: "Poste une capture de l'écran de victoire.", rewardFloors: 1 },
  { game: "Overwatch 2", title: "Termine une partie avec la médaille d'or aux éliminations", objective: "Termine 1 partie en Escarmouche rapide ou Classé avec la médaille d'or au nombre d'éliminations.", proof: "Poste une capture de l'écran de fin de partie montrant la médaille d'or.", rewardFloors: 2 },
  { game: "Overwatch 2", title: "Gagne une partie Overwatch en mode Classé", objective: "Remporte 1 partie en mode Classé.", proof: "Poste une capture de l'écran de victoire en Classé.", rewardFloors: 3 },

  // Rainbow Six Siege
  { game: "Rainbow Six Siege", title: "Gagne une partie en mode Rapide", objective: "Remporte 1 partie en mode Rapide (Quick Match).", proof: "Poste une capture de l'écran de victoire.", rewardFloors: 1 },
  { game: "Rainbow Six Siege", title: "Réalise 5 éliminations en une partie", objective: "Réalise au moins 5 éliminations au cours d'une seule partie.", proof: "Poste une capture du tableau de score final.", rewardFloors: 2 },
  { game: "Rainbow Six Siege", title: "Gagne une partie Siege en mode Classé", objective: "Remporte 1 partie en mode Classé.", proof: "Poste une capture de l'écran de victoire en Classé.", rewardFloors: 3 },

  // Dead by Daylight
  { game: "Dead by Daylight", title: "Échappe-toi en tant que Survivant", objective: "Termine 1 partie en tant que Survivant en t'échappant par une porte de sortie ou la trappe.", proof: "Poste une capture de l'écran de fin de partie montrant l'évasion.", rewardFloors: 1 },
  { game: "Dead by Daylight", title: "Élimine les 4 Survivants en tant que Tueur", objective: "Termine 1 partie en tant que Tueur en éliminant les 4 Survivants.", proof: "Poste une capture de l'écran de fin de partie montrant les 4 Survivants éliminés.", rewardFloors: 2 },
  { game: "Dead by Daylight", title: "Termine une partie sans subir de dégât", objective: "Termine 1 partie entière en tant que Survivant, 0 dégât subi face au Tueur.", proof: "Poste une capture des statistiques de fin de partie montrant 0 dégât subi.", rewardFloors: 3 },

  // Mario Kart
  { game: "Mario Kart", title: "Termine une course sur le podium", objective: "Termine une course en 150cc ou plus dans le top 3.", proof: "Poste une capture de l'écran de classement de fin de course.", rewardFloors: 1 },
  { game: "Mario Kart", title: "Remporte une coupe en 150cc", objective: "Remporte une coupe complète (4 courses) en 150cc.", proof: "Poste une capture de l'écran de classement final de la coupe.", rewardFloors: 2 },
  { game: "Mario Kart", title: "Remporte une course en 200cc", objective: "Termine en première place une course en 200cc.", proof: "Poste une capture de l'écran de classement de fin de course en 200cc.", rewardFloors: 3 },
] as const satisfies ReadonlyArray<TowerManualChallengeEntry>;

/**
 * Résout chaque `game` du catalogue en un `gameId` réel, en créant le `Game` si besoin.
 * Dédoublonnage par NOM exact (insensible à la casse) — ce catalogue ne connaît pas de
 * `steamAppId` fiable pour chaque jeu, donc jamais de cuid en dur ici. Utilisable par
 * `/tower-admin importer` (ou un script ponctuel équivalent) juste avant la création des
 * `TowerChallengeDefinition`. `client` est le client Prisma de transaction (`tx`) ou le client scopé obtenu via `getScopedPrisma`.
 */
export async function resolveTowerManualChallengeGameIds(
  client: { game: { findFirst: (args: unknown) => Promise<{ id: string } | null>; create: (args: unknown) => Promise<{ id: string }> } },
  addedById: string,
): Promise<Map<string, string>> {
  const names = [...new Set(TOWER_MANUAL_CHALLENGES.map(entry => entry.game))];
  const resolved = new Map<string, string>();
  for (const name of names) {
    const existing = await client.game.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true } });
    if (existing) { resolved.set(name, existing.id); continue; }
    const created = await client.game.create({ data: { name, source: "MANUAL", addedById } });
    resolved.set(name, created.id);
  }
  return resolved;
}
