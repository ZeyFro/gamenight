// Catalogue manuel de défis Tower ÉQUIPE (PR « claude-a/tower-catalogue-manuel ») : objectifs
// COLLECTIFS dans un jeu partagé, même format que tower-challenge-manual-catalogue.ts. Fichier
// séparé de tower-team-challenge-starter-catalogue.ts (ancien pack générique, désactivé par la
// migration 20261204130000_tower_catalogue_manuel_disable_legacy) : aucune des entrées ci-dessous
// n'y figurait, aucun titre existant n'est modifié.
import type { TowerManualChallengeEntry } from "@/lib/tower-challenge-manual-catalogue";

export const TOWER_TEAM_MANUAL_CHALLENGES: readonly TowerManualChallengeEntry[] = [
  { game: "Rocket League", title: "Gagnez 2 parties de Rocket League à 3", objective: "Gagnez 2 parties en 3c3 avec les mêmes 3 participants au cours de la même soirée.", proof: "Poste une capture de chacun des 2 écrans de victoire montrant les 3 participants.", rewardFloors: 3 },
  { game: "Among Us", title: "Gagnez une partie à 4 en Équipiers", objective: "Terminez une partie avec au moins 4 participants, tous en équipe Équipiers, en remportant la victoire.", proof: "Poste une capture de l'écran de victoire des Équipiers montrant l'équipe.", rewardFloors: 2 },
  { game: "Minecraft", title: "Construisez une structure commune à plusieurs", objective: "Construisez ensemble, avec au moins 2 participants, une structure commune au cours d'une même soirée.", proof: "Poste une capture de la structure terminée avec les participants visibles.", rewardFloors: 2 },
  { game: "VALORANT", title: "Gagnez une partie classée à 5", objective: "Remportez une partie en mode Classé avec 5 participants de la communauté dans la même équipe.", proof: "Poste une capture de l'écran de victoire montrant l'équipe de 5.", rewardFloors: 3 },
  { game: "League of Legends", title: "Gagnez une partie normale à 5", objective: "Remportez une partie en mode Normal avec 5 participants de la communauté dans la même équipe.", proof: "Poste une capture de l'écran de victoire montrant les 5 participants.", rewardFloors: 3 },
  { game: "Overwatch 2", title: "Gagnez une partie en groupe de 5", objective: "Remportez une partie en Escarmouche rapide ou Classé avec 5 participants de la communauté groupés ensemble.", proof: "Poste une capture de l'écran de victoire montrant le groupe.", rewardFloors: 2 },
] as const satisfies ReadonlyArray<TowerManualChallengeEntry>;
