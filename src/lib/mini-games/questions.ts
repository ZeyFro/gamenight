import "server-only";

/**
 * Banque du quiz, côté serveur seulement : le navigateur ne reçoit que la question en cours, et la bonne réponse après avoir répondu.
 * La bonne réponse est TOUJOURS `options[0]` ici ; l'ordre affiché est mélangé par jour (`dailyQuiz`). Un `id` ne se réutilise pas.
 */
export interface QuizQuestion {
  id: string;
  text: string;
  options: readonly [string, string, string, string];
}

export const QUIZ_BANK: readonly QuizQuestion[] = [
  { id: "minecraft-creeper", text: "Dans Minecraft, quel monstre s'approche en silence puis explose ?", options: ["Le Creeper", "L'Enderman", "Le Blaze", "La Sorcière"] },
  { id: "minecraft-portail", text: "Dans Minecraft, avec quel bloc construit-on un portail vers le Nether ?", options: ["L'obsidienne", "La pierre lisse", "La netherrack", "Le verre"] },
  { id: "minecraft-dragon", text: "Comment s'appelle la dimension où vit l'Ender Dragon ?", options: ["L'End", "Le Nether", "L'Overworld", "Le Void"] },
  { id: "mario-frere", text: "Comment s'appelle le frère de Mario ?", options: ["Luigi", "Wario", "Toad", "Yoshi"] },
  { id: "mario-debut", text: "Dans quel jeu d'arcade de 1981 Mario apparaît-il pour la première fois ?", options: ["Donkey Kong", "Pac-Man", "Space Invaders", "Super Mario Bros."] },
  { id: "mario-kart-bleu", text: "Dans Mario Kart, quel objet vise le joueur en tête ?", options: ["La carapace à épines", "La carapace verte", "La banane", "Le champignon"] },
  { id: "zelda-heros", text: "Comment s'appelle le héros de la série The Legend of Zelda ?", options: ["Link", "Zelda", "Ganon", "Epona"] },
  { id: "pokemon-25", text: "Quel Pokémon porte le numéro 25 du Pokédex national ?", options: ["Pikachu", "Évoli", "Salamèche", "Miaouss"] },
  { id: "pokemon-type", text: "Dans Pokémon, quel type est super efficace contre le type Feu ?", options: ["Eau", "Plante", "Insecte", "Acier"] },
  { id: "sonic-couleur", text: "De quelle couleur est Sonic ?", options: ["Bleu", "Rouge", "Vert", "Jaune"] },
  { id: "sonic-studio", text: "Quel éditeur est à l'origine de Sonic ?", options: ["Sega", "Nintendo", "Capcom", "Konami"] },
  { id: "tetris-pays", text: "Dans quel pays Tetris a-t-il été créé en 1984 ?", options: ["En URSS", "Au Japon", "Aux États-Unis", "Au Royaume-Uni"] },
  { id: "pacman-fantomes", text: "Combien de fantômes poursuivent Pac-Man dans le jeu d'origine ?", options: ["4", "3", "5", "6"] },
  { id: "lol-equipe", text: "Dans League of Legends, combien de joueurs compte une équipe sur la Faille de l'invocateur ?", options: ["5", "4", "6", "3"] },
  { id: "lol-studio", text: "Quel studio développe League of Legends ?", options: ["Riot Games", "Valve", "Blizzard", "Ubisoft"] },
  { id: "valorant-studio", text: "Quel studio développe Valorant ?", options: ["Riot Games", "Epic Games", "Valve", "Respawn"] },
  { id: "cs-bombe", text: "Dans Counter-Strike, quel camp pose la bombe ?", options: ["Les terroristes", "Les antiterroristes", "Les deux", "Aucun"] },
  { id: "steam-societe", text: "Quelle entreprise possède Steam ?", options: ["Valve", "Microsoft", "Epic Games", "Sony"] },
  { id: "fortnite-studio", text: "Quel studio développe Fortnite ?", options: ["Epic Games", "Activision", "Riot Games", "EA"] },
  { id: "rocket-league", text: "Dans Rocket League, avec quoi joue-t-on au football ?", options: ["Des voitures", "Des robots", "Des vaisseaux", "Des motos"] },
  { id: "among-us", text: "Dans Among Us, comment appelle-t-on le traître ?", options: ["L'imposteur", "Le saboteur", "Le loup", "L'espion"] },
  { id: "overwatch-studio", text: "Quel studio développe Overwatch ?", options: ["Blizzard", "Bungie", "Valve", "Riot Games"] },
  { id: "portal-heroine", text: "Quel est le nom de l'héroïne de Portal ?", options: ["Chell", "GLaDOS", "Alyx", "Samus"] },
  { id: "halflife-arme", text: "Quel outil est devenu l'emblème de Gordon Freeman, dans Half-Life ?", options: ["Le pied-de-biche", "La clé anglaise", "La hache", "Le marteau"] },
  { id: "metroid-heroine", text: "Comment s'appelle la chasseuse de primes de la série Metroid ?", options: ["Samus Aran", "Lara Croft", "Jill Valentine", "Bayonetta"] },
  { id: "tombraider-heroine", text: "Quelle héroïne explore des tombeaux dans Tomb Raider ?", options: ["Lara Croft", "Aloy", "Ellie", "Samus Aran"] },
  { id: "witcher-heros", text: "Comment s'appelle le sorceleur héros de The Witcher ?", options: ["Geralt de Riv", "Vesemir", "Jaskier", "Arthur Morgan"] },
  { id: "rdr2-heros", text: "Quel personnage incarne-t-on pendant l'essentiel de Red Dead Redemption 2 ?", options: ["Arthur Morgan", "John Marston", "Dutch van der Linde", "Micah Bell"] },
  { id: "gta5-ville", text: "Dans quelle ville fictive se déroule une grande partie de GTA V ?", options: ["Los Santos", "Liberty City", "Vice City", "San Fierro"] },
  { id: "skyrim-serie", text: "Skyrim appartient à quelle série ?", options: ["The Elder Scrolls", "Dragon Age", "Fallout", "Diablo"] },
  { id: "elden-ring", text: "Quel studio a développé Elden Ring ?", options: ["FromSoftware", "CD Projekt Red", "Square Enix", "Capcom"] },
  { id: "hollow-knight", text: "Quel studio a créé Hollow Knight ?", options: ["Team Cherry", "Supergiant Games", "ConcernedApe", "Motion Twin"] },
  { id: "hades-studio", text: "Quel studio a créé Hades ?", options: ["Supergiant Games", "Team Cherry", "Klei", "Devolver"] },
  { id: "stardew-createur", text: "Qui a créé Stardew Valley ?", options: ["ConcernedApe", "Toby Fox", "Notch", "Edmund McMillen"] },
  { id: "undertale-createur", text: "Qui a créé Undertale ?", options: ["Toby Fox", "ConcernedApe", "Notch", "Phil Fish"] },
  { id: "minecraft-createur", text: "Quel créateur est à l'origine de Minecraft ?", options: ["Notch", "Toby Fox", "Gabe Newell", "Hideo Kojima"] },
  { id: "playstation-marque", text: "Quelle entreprise fabrique la PlayStation ?", options: ["Sony", "Sega", "Nintendo", "Microsoft"] },
  { id: "xbox-marque", text: "Quelle entreprise fabrique la Xbox ?", options: ["Microsoft", "Sony", "Nintendo", "Atari"] },
  { id: "switch-marque", text: "Quelle entreprise a sorti la Switch ?", options: ["Nintendo", "Sony", "Valve", "Sega"] },
  { id: "mgs-createur", text: "Quel créateur est associé à la série Metal Gear Solid ?", options: ["Hideo Kojima", "Shigeru Miyamoto", "Hidetaka Miyazaki", "Yu Suzuki"] },
  { id: "miyamoto", text: "Quel créateur japonais est le père de Mario ?", options: ["Shigeru Miyamoto", "Hideo Kojima", "Satoru Iwata", "Masahiro Sakurai"] },
  { id: "ff-studio", text: "Quel éditeur publie aujourd'hui la série Final Fantasy ?", options: ["Square Enix", "Capcom", "Bandai Namco", "Atlus"] },
  { id: "sf-personnage", text: "Dans Street Fighter, quel personnage lance le « Hadoken » avec un bandeau rouge ?", options: ["Ryu", "Guile", "Blanka", "Dhalsim"] },
  { id: "kirby-couleur", text: "De quelle couleur est Kirby ?", options: ["Rose", "Bleu", "Blanc", "Violet"] },
  { id: "de-six", text: "Sur un dé classique à six faces, quelle est la somme de deux faces opposées ?", options: ["7", "6", "8", "9"] },
];
