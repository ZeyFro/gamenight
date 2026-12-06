import { describe, it, expect } from "vitest";
import { normalizeForSearch, matchesGameSearch, filterLocalGames, excludeLocalIgdbIds, uniqueGameOptions, uniqueLibraryGames, equivalentGameIds } from "@/lib/game-search";

describe("normalizeForSearch (sélecteur de jeu, création de tournoi)", () => {
  it("aplatit la casse", () => {
    expect(normalizeForSearch("Minecraft")).toBe("minecraft");
  });

  it("aplatit les diacritiques", () => {
    expect(normalizeForSearch("Pokémon")).toBe("pokemon");
  });

  it("retire les espaces de bord", () => {
    expect(normalizeForSearch("  Splatoon  ")).toBe("splatoon");
  });
});

describe("filterLocalGames", () => {
  const games = [
    { name: "Minecraft" },
    { name: "Pokémon Écarlate" },
    { name: "Valheim" },
  ];

  it("requête vide : renvoie tous les jeux", () => {
    expect(filterLocalGames(games, "")).toEqual(games);
  });

  it("filtre par sous-chaîne insensible à la casse", () => {
    expect(filterLocalGames(games, "mine")).toEqual([{ name: "Minecraft" }]);
  });

  it("filtre insensible aux accents (recherche sans accent trouve un nom accentué)", () => {
    expect(filterLocalGames(games, "pokemon")).toEqual([{ name: "Pokémon Écarlate" }]);
  });

  it("aucune correspondance : tableau vide", () => {
    expect(filterLocalGames(games, "zelda")).toEqual([]);
  });

  it("alias courant (bug signalé par Maxime) : « CS2 » trouve « Counter-Strike 2 »", () => {
    const withCs2 = [...games, { name: "Counter-Strike 2" }];
    expect(filterLocalGames(withCs2, "CS2")).toEqual([{ name: "Counter-Strike 2" }]);
    expect(filterLocalGames(withCs2, "cs2")).toEqual([{ name: "Counter-Strike 2" }]);
  });
});

describe("excludeLocalIgdbIds", () => {
  const candidates = [
    { igdbId: 1, name: "A" },
    { igdbId: 2, name: "B" },
    { igdbId: 3, name: "C" },
  ];

  it("retire les candidats déjà présents localement (même igdbId)", () => {
    expect(excludeLocalIgdbIds(candidates, new Set([2]))).toEqual([
      { igdbId: 1, name: "A" },
      { igdbId: 3, name: "C" },
    ]);
  });

  it("ensemble vide : ne retire rien", () => {
    expect(excludeLocalIgdbIds(candidates, new Set())).toEqual(candidates);
  });

  it("tout est local : tableau vide", () => {
    expect(excludeLocalIgdbIds(candidates, new Set([1, 2, 3]))).toEqual([]);
  });
});

describe("uniqueGameOptions (doublons visibles des sélecteurs de jeux)", () => {
  it("replie une ligne Steam et sa fiche IGDB du même jeu sur la première, sans toucher la liste reçue", () => {
    const games = [
      { id: "steam-60-parsecs", name: "60 Parsecs!", steamAppId: 646810, igdbId: null },
      { id: "igdb-60-parsecs", name: "60  parsecs!", steamAppId: null, igdbId: 112135 },
      { id: "valheim", name: "Valheim", steamAppId: 892970, igdbId: 126513 },
    ];

    expect(uniqueGameOptions(games)).toEqual([games[0], games[2]]);
    expect(games).toHaveLength(3);
  });

  it("garde les deux lignes quand le nom diffère : « 60 Seconds! » n'est pas « 60 Seconds! Reatomized »", () => {
    const games = [
      { id: "original", name: "60 Seconds!", steamAppId: null, igdbId: 1001 },
      { id: "reatomized", name: "60 Seconds! Reatomized", steamAppId: null, igdbId: 1002 },
    ];

    expect(uniqueGameOptions(games)).toEqual(games);
  });

  it("garde deux jeux distincts de même nom mais de fiches IGDB différentes (remake, réédition)", () => {
    const games = [
      { id: "resident-evil-4-2005", name: "Resident Evil 4", steamAppId: null, igdbId: 1001 },
      { id: "resident-evil-4-2023", name: "Resident Evil 4", steamAppId: null, igdbId: 2002 },
    ];

    expect(uniqueGameOptions(games)).toEqual(games);
  });

  it("garde l'id de la première ligne (celui que le formulaire soumet) et l'ordre d'entrée", () => {
    const games = [
      { id: "premier", name: " 60 parsecs!", steamAppId: 1, igdbId: null },
      { id: "second", name: "60 Parsecs!", steamAppId: null, igdbId: 2 },
      { id: "autre", name: "A Plague Tale", steamAppId: null, igdbId: 3 },
    ];

    expect(uniqueGameOptions(games).map((game) => game.id)).toEqual(["premier", "autre"]);
  });

  it("la recherche sur la liste repliée trouve le jeu une fois et garde les deux éditions", () => {
    const games = [
      { id: "steam-60-parsecs", name: "60 Parsecs!", steamAppId: 646810, igdbId: null },
      { id: "igdb-60-parsecs", name: "60 parsecs!", steamAppId: null, igdbId: 112135 },
      { id: "original", name: "60 Seconds!", steamAppId: null, igdbId: 1001 },
      { id: "reatomized", name: "60 Seconds! Reatomized", steamAppId: null, igdbId: 1002 },
    ];
    const options = uniqueGameOptions(games);

    expect(filterLocalGames(options, "60 parsecs").map((game) => game.id)).toEqual(["steam-60-parsecs"]);
    expect(filterLocalGames(options, "60 seconds").map((game) => game.id)).toEqual(["original", "reatomized"]);
  });
});

describe("equivalentGameIds (filtres qui couvrent une ligne repliée)", () => {
  const games = [
    { id: "steam-60-parsecs", name: "60 Parsecs!", steamAppId: 646810, igdbId: null },
    { id: "igdb-60-parsecs", name: "60 parsecs!", steamAppId: null, igdbId: 112135 },
    { id: "original", name: "60 Seconds!", steamAppId: null, igdbId: 1001 },
    { id: "reatomized", name: "60 Seconds! Reatomized", steamAppId: null, igdbId: 1002 },
    { id: "re4-2005", name: "Resident Evil 4", steamAppId: null, igdbId: 2001 },
    { id: "re4-2023", name: "Resident Evil 4", steamAppId: null, igdbId: 2023 },
  ];

  it("renvoie toutes les lignes du même jeu, y compris celle que le sélecteur replie", () => {
    expect(equivalentGameIds(games, "steam-60-parsecs")).toEqual(["steam-60-parsecs", "igdb-60-parsecs"]);
    expect(equivalentGameIds(games, "igdb-60-parsecs")).toEqual(["steam-60-parsecs", "igdb-60-parsecs"]);
  });

  it("ne regroupe jamais deux éditions distinctes ni deux fiches IGDB différentes", () => {
    expect(equivalentGameIds(games, "original")).toEqual(["original"]);
    expect(equivalentGameIds(games, "reatomized")).toEqual(["reatomized"]);
    expect(equivalentGameIds(games, "re4-2005")).toEqual(["re4-2005"]);
    expect(equivalentGameIds(games, "re4-2023")).toEqual(["re4-2023"]);
  });

  it("id inconnu : renvoie seulement l'id demandé, jamais un autre jeu", () => {
    expect(equivalentGameIds(games, "inconnu")).toEqual(["inconnu"]);
  });
});

describe("uniqueLibraryGames (doublons de la bibliothèque)", () => {
  it("replie la fiche IGDB sur la fiche Steam du même jeu, même si l'IGDB arrive en premier", () => {
    const games = [
      { id: "igdb-aimlabs", name: "Aimlabs", steamAppId: null, igdbId: 205903 },
      { id: "steam-aimlabs", name: "Aimlabs", steamAppId: 714010, igdbId: null },
      { id: "steam-apex", name: "Apex Legends", steamAppId: 1172470, igdbId: 112657 },
    ];

    expect(uniqueLibraryGames(games).map((game) => game.id)).toEqual(["steam-aimlabs", "steam-apex"]);
    // Aucune modification de la liste reçue.
    expect(games.map((game) => game.id)).toEqual(["igdb-aimlabs", "steam-aimlabs", "steam-apex"]);
  });

  it("garde deux jeux différents et deux éditions réellement distinctes", () => {
    const games = [
      { id: "parsecs", name: "60 Parsecs!", steamAppId: 646810, igdbId: null },
      { id: "seconds", name: "60 Seconds!", steamAppId: 368360, igdbId: null },
      { id: "reatomized", name: "60 Seconds! Reatomized", steamAppId: 1019370, igdbId: null },
    ];
    expect(uniqueLibraryGames(games).map((game) => game.id)).toEqual(["parsecs", "seconds", "reatomized"]);
  });

  it("laisse intacte une bibliothèque déjà sans doublon, dans son ordre d'affichage", () => {
    const games = [
      { id: "a", name: "Valheim", steamAppId: 892970, igdbId: 126513 },
      { id: "b", name: "Hades II", steamAppId: 1145350, igdbId: null },
    ];
    expect(uniqueLibraryGames(games)).toEqual(games);
  });
});

describe("uniqueGameOptions (suggestions des formulaires de soirée et de tournoi)", () => {
  it("ne ressort qu'une fois un même jeu écrit avec une casse, des accents ou des espaces différents", () => {
    const games = [
      { id: "a", name: "9 Kings", steamAppId: 1, igdbId: null },
      { id: "b", name: "  9  KINGS ", steamAppId: null, igdbId: 2 },
      { id: "c", name: "Pokémon", steamAppId: null, igdbId: 3 },
      { id: "d", name: "pokemon", steamAppId: null, igdbId: 3 },
    ];

    expect(uniqueGameOptions(games).map((g) => g.id)).toEqual(["a", "c"]);
  });

  it("replie deux lignes de même steamAppId", () => {
    const games = [
      { id: "a", name: "9 Kings", steamAppId: 5, igdbId: 9 },
      { id: "b", name: "9 Kings", steamAppId: 5, igdbId: null },
    ];

    expect(uniqueGameOptions(games)).toEqual([games[0]]);
  });
});

describe("matchesGameSearch", () => {
  it("alias connu : « CS2 » trouve « Counter-Strike 2 », sans accent ni casse", () => {
    expect(matchesGameSearch("Counter-Strike 2", "CS2")).toBe(true);
    expect(matchesGameSearch("Pokémon Écarlate", "pokemon")).toBe(true);
  });
  it("requête vide : tout correspond ; requête sans lien : rien", () => {
    expect(matchesGameSearch("Valheim", "  ")).toBe(true);
    expect(matchesGameSearch("Valheim", "CS2")).toBe(false);
  });
});
