// Jeux gratuits parmi les 25 du catalogue #845 (`tower-challenge-popular-games-catalogue.ts`).
//
// Utilisé par la cascade de repli du tirage Tower (bug Melah/CS2, 05/12/2026, niveau 2 : « jeu
// gratuit ») : un défi pour un jeu gratuit peut être proposé à un joueur même s'il ne le possède pas
// encore, car aucun achat n'est requis pour y jouer.
//
// Statut free-to-play vérifié (source : pages boutique Steam/éditeur à la date du 05/12/2026, le jeu
// se lance sans achat ; un jeu avec un abonnement payant obligatoire ou une version boutique payante
// n'est PAS listé ici même s'il existe une offre d'essai) :
export const TOWER_FREE_TO_PLAY_POPULAR_GAMES: readonly string[] = [
  "CS2", // Free-to-play depuis le 09/2018 (retrait de l'achat requis).
  "Valorant", // Free-to-play depuis son lancement (Riot).
  "LoL", // Free-to-play depuis son lancement (Riot).
  "Fortnite", // Free-to-play depuis son lancement (Epic).
  "Apex", // Free-to-play depuis son lancement (Respawn/EA).
  "Overwatch 2", // Free-to-play depuis le 10/2022 (Blizzard).
  "Deadlock", // Accès anticipé gratuit (invitation Steam), Valve.
  "Dota 2", // Free-to-play depuis son lancement (Valve).
  "Marvel Rivals", // Free-to-play depuis son lancement (NetEase).
  "Rocket League", // Free-to-play depuis le 09/2020 (Epic/Psyonix).
  "Fall Guys", // Free-to-play depuis le 06/2022 (Epic/Mediatonic).
  "Rainbow Six Siege", // Free-to-play depuis le 2024 (Ubisoft).
  "PUBG", // Free-to-play depuis le 01/2022 (Krafton).
];

export function isTowerFreeToPlayPopularGame(label: string): boolean {
  return TOWER_FREE_TO_PLAY_POPULAR_GAMES.includes(label);
}

/**
 * Nom réel (tel qu'utilisé par `exampleGames` du catalogue de genre #846) pour chaque jeu gratuit du
 * catalogue #845, quand il diffère du libellé court — utilisé pour le niveau 3 (genre lié à un jeu
 * gratuit) sans dépendre d'une ligne `Game` existante.
 */
export const TOWER_FREE_TO_PLAY_REAL_NAMES: Readonly<Record<string, string>> = {
  "CS2": "Counter-Strike 2",
  "LoL": "League of Legends",
  "Apex": "Apex Legends",
  "PUBG": "PUBG: Battlegrounds",
};
