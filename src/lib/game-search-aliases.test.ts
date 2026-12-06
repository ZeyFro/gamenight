import { describe, it, expect } from "vitest";
import { expandGameSearchQuery } from "@/lib/game-search-aliases";

describe("expandGameSearchQuery", () => {
  it("requête sans alias : renvoie seulement la requête d'origine", () => {
    expect(expandGameSearchQuery("Minecraft")).toEqual(["Minecraft"]);
  });

  it("CS2 -> inclut Counter-Strike 2", () => {
    expect(expandGameSearchQuery("CS2")).toEqual(["CS2", "Counter-Strike 2"]);
  });

  it("insensible à la casse", () => {
    expect(expandGameSearchQuery("cs2")).toEqual(["cs2", "Counter-Strike 2"]);
    expect(expandGameSearchQuery("Lol")).toEqual(["Lol", "League of Legends"]);
  });

  it("CSGO -> Counter-Strike", () => {
    expect(expandGameSearchQuery("CSGO")).toEqual(["CSGO", "Counter-Strike"]);
  });

  it("R6 -> Rainbow Six Siege", () => {
    expect(expandGameSearchQuery("R6")).toEqual(["R6", "Rainbow Six Siege"]);
  });

  it("GTA -> Grand Theft Auto", () => {
    expect(expandGameSearchQuery("GTA")).toEqual(["GTA", "Grand Theft Auto"]);
  });

  it("OW2 -> Overwatch 2, OW -> Overwatch", () => {
    expect(expandGameSearchQuery("OW2")).toEqual(["OW2", "Overwatch 2"]);
    expect(expandGameSearchQuery("OW")).toEqual(["OW", "Overwatch"]);
  });

  it("PUBG n'est pas un alias (le nom officiel matche déjà)", () => {
    expect(expandGameSearchQuery("PUBG")).toEqual(["PUBG"]);
  });

  it("DBD -> Dead by Daylight, HD2 -> Helldivers 2, SoT -> Sea of Thieves", () => {
    expect(expandGameSearchQuery("DBD")).toEqual(["DBD", "Dead by Daylight"]);
    expect(expandGameSearchQuery("HD2")).toEqual(["HD2", "Helldivers 2"]);
    expect(expandGameSearchQuery("SoT")).toEqual(["SoT", "Sea of Thieves"]);
  });

  it("ne matche jamais en sous-chaîne (correspondance exacte du terme tapé)", () => {
    expect(expandGameSearchQuery("super cs2 pro")).toEqual(["super cs2 pro"]);
  });

  it("requête vide ou espaces seuls : pas d'alias", () => {
    expect(expandGameSearchQuery("")).toEqual([""]);
    expect(expandGameSearchQuery("   ")).toEqual([""]);
  });

  it("espaces de bord retirés avant comparaison à l'alias", () => {
    expect(expandGameSearchQuery("  cs2  ")).toEqual(["cs2", "Counter-Strike 2"]);
  });
});

describe("gameNameSearchWhere", () => {
  it("alias connu : deux conditions ; sinon une seule (comportement inchangé)", async () => {
    const { gameNameSearchWhere } = await import("./game-search-aliases");
    expect(gameNameSearchWhere("CS2").OR.map((c) => c.name.contains)).toEqual(["CS2", "Counter-Strike 2"]);
    expect(gameNameSearchWhere("Valheim").OR).toEqual([{ name: { contains: "Valheim", mode: "insensitive" } }]);
  });
});
