import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BannerFx } from "@/components/ProfileCosmetics";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BOOSTER_ELIGIBILITY_KEY,
  PROFILE_COSMETICS,
  PROFILE_KIND_FIELD,
  contrastRatio,
  earnedKeysFor,
  getProfileCosmetic,
  isProfileCustomizationEnabled,
  isAwaitingRule,
  isRetiredFromShop,
  isRotationOnly,
  profileRotationItems,
  profileShopItems,
  profileShopPrice,
  validateShowcaseSize,
  type EarnProgress,
} from "./profile-cosmetics";
import { AURAS } from "./auras";
import { cosmeticRarity } from "@/components/v6/cosmetic-rarity";
import { getTowerPersonalRank } from "./tower-ranks";
import { getPurchasableItem, XP_SHOP_ITEMS, xpShopItemsForSale } from "./xp-shop";

const css = readFileSync(new URL("../app/profile-cosmetics.css", import.meta.url), "utf8");
/** Corps des `@keyframes pc-*` (accolades équilibrées). */
function keyframeBodies(source: string): string[] {
  const bodies: string[] = [];
  for (const match of source.matchAll(/@keyframes pc-[\w-]+ \{/g)) {
    const start = (match.index ?? 0) + match[0].length;
    let depth = 1;
    let end = start;
    while (depth > 0 && end < source.length) {
      if (source[end] === "{") depth += 1;
      if (source[end] === "}") depth -= 1;
      end += 1;
    }
    bodies.push(source.slice(start, end - 1));
  }
  return bodies;
}
const none: EarnProgress = { floors: 0, grade: "Régulier", seasonsCompleted: 0, tournamentWins: 0, challengesValidated: 0 };

afterEach(() => vi.unstubAllEnvs());

describe("drapeau PROFILE_CUSTOMIZATION_ENABLED", () => {
  it.each([[undefined, false], ["", false], ["false", false], ["TRUE", false], ["1", false], ["true", true]])("valeur %s : %s", (value, expected) => {
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", value as string);
    expect(isProfileCustomizationEnabled()).toBe(expected);
  });
});

describe("catalogue", () => {
  it("a des identifiants uniques, distincts de la boutique historique, et un champ de personnalisation par type", () => {
    const ids = PROFILE_COSMETICS.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    const legacy = new Set<string>(XP_SHOP_ITEMS.map((item) => item.id));
    expect(ids.filter((id) => legacy.has(id))).toEqual([]);
    for (const item of PROFILE_COSMETICS) expect(PROFILE_KIND_FIELD[item.kind]).toBeTruthy();
  });

  it("définit une classe CSS pour chaque identifiant (rendu par classe, jamais par valeur libre)", () => {
    // Les titres sont du texte et les auras un dessin SVG (`AURA_ART`, un par identifiant imposé par le type) : aucune classe.
    for (const item of PROFILE_COSMETICS.filter((entry) => entry.kind !== "PROFILE_TITLE" && !entry.id.startsWith("aura-"))) {
      // Bannières de thème (S01) : une règle par thème, l'année ne change pas le dessin.
      expect(css, item.id).toContain(item.id.startsWith("theme-banniere-") ? `[class*="pc-${item.id.replace(/\d{4}$/, "")}"]` : `.pc-${item.id}`);
    }
  });

  it("S01 : chaque bannière de thème a son décor dessiné, sans image ni ressource externe, différent d'un thème à l'autre", () => {
    const drawn = PROFILE_COSMETICS.filter((item) => item.id.startsWith("theme-banniere-")).map((item) => renderToStaticMarkup(createElement(BannerFx, { id: item.id })));
    expect(drawn.length).toBeGreaterThan(0);
    for (const html of drawn) {
      expect(html).toContain('class="pc-scene"');
      expect(html).not.toMatch(/<image|<img|url\(|href=| id="/);
    }
    expect(new Set(drawn.map((html) => html.replace(/theme-banniere-[a-z]+-\d{4}/, ""))).size).toBe(4);
    expect(renderToStaticMarkup(createElement(BannerFx, { id: "banner-aurora" }))).not.toContain("<svg");
  });

  it("garde l'obtention gagnée et boosters hors de la boutique (jamais achetable)", () => {
    const shopIds = new Set(profileShopItems().map((item) => item.id));
    for (const item of PROFILE_COSMETICS) {
      if (item.acquisition.mode === "SHOP" && !isRetiredFromShop(item) && !isRotationOnly(item)) expect(shopIds.has(item.id)).toBe(true);
      else {
        expect(shopIds.has(item.id), item.id).toBe(false);
        expect(profileShopPrice(item.id), item.id).toBeNull();
      }
    }
    expect(profileShopPrice("inconnu")).toBeNull();
    expect(profileShopPrice("fx-flames")).toBe(800);
  });

  it("ne vend plus aucune bannière, garde les deux retirées au catalogue et la bannière de saison gagnée", () => {
    expect(profileShopItems().filter((item) => item.kind === "BANNER_FX")).toEqual([]);
    expect(PROFILE_COSMETICS.filter(isRetiredFromShop).map((item) => item.id)).toEqual(["frame-pulse", "frame-orbit", "banner-aurora", "banner-nebula"]);
    for (const id of ["frame-pulse", "frame-orbit", "banner-aurora", "banner-nebula"]) {
      expect(getProfileCosmetic(id)?.acquisition.mode, id).toBe("SHOP"); // la possession (`resolveOwnedIds`) en dépend
      expect(profileShopPrice(id), id).toBeNull();
    }
    expect(getProfileCosmetic("banner-season")?.acquisition).toEqual({ mode: "EARNED", rule: { type: "seasons", min: 1 }, hint: "Terminer une saison Tower." });
  });

  it("ne vend plus aucun cadre, dans les deux boutiques ; les cadres gagnés et de soutien restent acquis", () => {
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    expect(profileRotationItems().filter((item) => item.id.startsWith("frame-"))).toEqual([]);
    expect(xpShopItemsForSale().map((item) => item.kind)).not.toContain("FRAME");
    for (const id of ["frame-pulse", "frame-orbit", "frame-nebula", "frame-solar"]) expect(getPurchasableItem(id), id).toBeNull();
    expect(getPurchasableItem("title-strategist")).toEqual({ id: "title-strategist", price: 250 });
    expect(getProfileCosmetic("frame-champion")?.acquisition.mode).toBe("EARNED");
    expect(getProfileCosmetic("frame-nitro")?.acquisition.mode).toBe("BOOSTER");
  });

  it("27 auras de type FRAME_FX : jamais dans la boutique permanente, celles à gagner nulle part en vente, toutes avec une règle", () => {
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    expect(AURAS).toHaveLength(27);
    const weekly = new Set(profileRotationItems().map((item) => item.id));
    const everything = earnedKeysFor({ floors: BigInt(1_000_000), grade: "King of the Tower", seasonsCompleted: 99, tournamentWins: 99, challengesValidated: 999 });
    for (const aura of AURAS) {
      const item = getProfileCosmetic(aura.id)!;
      expect(item.kind, aura.id).toBe("FRAME_FX");
      expect(item.id.length).toBeLessThanOrEqual(64); // colonne `frameFxId`
      expect(getPurchasableItem(aura.id), aura.id).toBeNull();
      expect(profileShopItems().some((sold) => sold.id === aura.id), aura.id).toBe(false);
      expect(weekly.has(aura.id), aura.id).toBe(aura.source === "SHOP");
      expect(isAwaitingRule(item), aura.id).toBe(false);
      // Album et pass ont leur propre service d'attribution, jamais la synchronisation générale.
      expect(everything.includes(aura.id), aura.id).toBe(aura.source !== "SHOP" && !["aura-poussiere-cosmique", "aura-compagnon", "aura-comete"].includes(aura.id));
    }
    expect(AURAS.filter((aura) => aura.rarity === "SUMMIT").map((aura) => [aura.id, weekly.has(aura.id)])).toEqual([["aura-singularite", false]]);
  });

  it.each<[string, Partial<EarnProgress>, Partial<EarnProgress>]>([
    ["aura-lucioles", { floors: 20 }, { floors: 19 }],
    ["aura-orage", { tournamentWins: 1 }, { tournamentWins: 0 }],
    ["aura-ascension", { seasonsCompleted: 1 }, { seasonsCompleted: 0 }],
    ["aura-eclipse", { seasonsCompleted: 3 }, { seasonsCompleted: 2 }],
    ["aura-singularite", { grade: "Grande Famille" }, { grade: "Gardien" }],
  ])("%s : gagnée au seuil exact, pas avant", (id, enough, short) => {
    expect(earnedKeysFor({ ...none, ...enough })).toContain(id);
    expect(earnedKeysFor({ ...none, ...short })).not.toContain(id);
  });

  it("aura d’album : légendaire, gagnée avec un jeu complet, même texte que le titre, ni vendue ni en rotation", () => {
    const aura = getProfileCosmetic("aura-poussiere-cosmique")!;
    expect(aura.acquisition).toEqual({ mode: "EARNED", rule: { type: "completedAlbums", min: 1 }, hint: "Compléter à 100 % l’album d’un jeu, cartes exclusives comprises.".replaceAll("’", "'") });
    expect(getProfileCosmetic("ptitle-album")!.acquisition).toEqual(aura.acquisition);
    expect(AURAS.find((item) => item.id === aura.id)).toMatchObject({ rarity: "LEGENDARY", source: "COLLECTION" });
    expect(profileRotationItems().map((item) => item.id)).not.toContain(aura.id);
  });

  it("raretés choisies : Comète et Dernière marche Mythiques, Confettis Légendaire, jamais vendus", () => {
    for (const [id, rarity] of [["aura-comete", "MYTHIC"], ["aura-derniere-marche", "MYTHIC"], ["fx-confetti", "LEGENDARY"]] as const) {
      const item = getProfileCosmetic(id)!;
      expect(cosmeticRarity(item), id).toBe(rarity);
      expect(item.acquisition.mode, id).toBe("EARNED");
      expect(profileRotationItems().map((entry) => entry.id)).not.toContain(id);
    }
  });

  it("V07 : un cosmétique tous les 10 étages, au seuil exact ; ni cadre, ni bannière, ni vente", () => {
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    const names = (floors: number) => earnedKeysFor({ ...none, floors, grade: getTowerPersonalRank(floors, 0) }).map((id) => getProfileCosmetic(id)!.name);
    const steps: [number, string][] = [[10, "Étages de la Tour"], [20, "Lucioles"], [30, "Flammes de Ranker"], [40, "Pierre gravée"], [50, "Étincelles"], [60, "Salle des coffres"], [70, "Ascenseur"], [80, "Vent d'altitude"], [90, "Dernière marche"], [100, "Violet Irrégulier"]];
    for (const [floor, name] of steps) {
      expect(names(floor), name).toContain(name);
      expect(names(floor - 1), name).not.toContain(name);
    }
    const gated = PROFILE_COSMETICS.filter((item) => item.acquisition.mode === "EARNED" && item.acquisition.gate && !item.id.startsWith("theme-") && !item.id.startsWith("ptitle-etage-"));
    expect(gated).toHaveLength(8);
    // Au-delà du centième, jusqu'à l'étage 400 : un titre à chaque dizaine, au seuil exact.
    for (let floor = 110; floor <= 400; floor += 10) {
      const title = getProfileCosmetic(`ptitle-etage-${floor}`)!.name;
      expect(names(floor), String(floor)).toContain(title);
      expect(names(floor - 1), String(floor)).not.toContain(title);
      expect(getPurchasableItem(`ptitle-etage-${floor}`)).toBeNull();
    }
    for (const item of gated) {
      expect(item.id).not.toMatch(/^(frame|banner)-/);
      expect(getPurchasableItem(item.id), item.id).toBeNull();
      expect(profileRotationItems().some(({ id }) => id === item.id), item.id).toBe(false);
    }
    expect(getProfileCosmetic("name-engraved")!.acquisition).toMatchObject({ hint: "Étage 40 de la Tour" });
  });

  it("V07 : les titres d'étage portent de vrais noms, tous différents, du plus modeste au plus légendaire", () => {
    const titles = PROFILE_COSMETICS.filter((item) => item.kind === "PROFILE_TITLE");
    expect(titles.filter((item) => item.id.startsWith("ptitle-etage-")).map((item) => item.name)).toEqual([
      "Premier de cordée", "Souffle d’altitude", "Franchisseur de brumes", "Chevaucheur de vents", "Dompteur de vertige",
      "Gravisseur d’orages", "Sentinelle des cimes", "Porteur de foudre", "Funambule du vide", "Conquérant des nuées",
      "Éclaireur du firmament", "Veilleur d’aurores", "Héraut du zénith", "Tisseur d’horizons", "Pèlerin des étoiles",
      "Forgeur de constellations", "Passeur de galaxies", "Cœur de comète", "Dévoreur d’éclipses", "Astre vivant",
      "Flamme immortelle", "Colosse céleste", "Phénix des hauteurs", "Titan aux mille marches", "Mythe en marche",
      "Régent de l’infini", "Architecte des cieux", "Par-delà les dieux", "Au seuil de l’éternité", "Apothéose de la Tour",
    ]);
    expect(new Set(titles.map((item) => item.name)).size).toBe(titles.length);
  });

  it("dessins SVG : visibles et immobiles quand les animations sont coupées, contrairement aux couches CSS", () => {
    expect(css.match(/\.pc-layer:not\(\.pc-layer-art\) \{ display: none; \}/g)).toHaveLength(2);
  });

  it("couvre les types demandés, avec des éléments gagnés, achetables et exclusifs boosters", () => {
    expect(new Set(PROFILE_COSMETICS.map((item) => item.kind))).toEqual(new Set(Object.keys(PROFILE_KIND_FIELD)));
    for (const mode of ["SHOP", "EARNED", "BOOSTER"]) expect(PROFILE_COSMETICS.some((item) => item.acquisition.mode === mode)).toBe(true);
  });

  it("n'expose aucune notion d'avantage de jeu", () => {
    const serialized = JSON.stringify(PROFILE_COSMETICS).toLowerCase();
    for (const word of ["xpbonus", "bonus d'xp", "priorité", "priority", "floorsbonus"]) expect(serialized).not.toContain(word);
  });

  it("garde le drapeau booster hors du catalogue (simple drapeau d'éligibilité)", () => {
    expect(getProfileCosmetic(BOOSTER_ELIGIBILITY_KEY)).toBeNull();
  });
});

describe("accessibilité : contraste", () => {
  const backgrounds = ["#101014", "#1a1a20"];
  it("garde chaque couleur de pseudo lisible (≥ 4,5:1) sur les fonds de l'app", () => {
    const styles = PROFILE_COSMETICS.filter((item) => item.kind === "NAME_STYLE");
    expect(styles.length).toBeGreaterThan(3);
    for (const item of styles) for (const color of item.preview ?? []) for (const bg of backgrounds) {
      expect(contrastRatio(color, bg), `${item.id} ${color} sur ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("garde le texte clair lisible (≥ 4,5:1) sur chaque thème de carte", () => {
    const themes = PROFILE_COSMETICS.filter((item) => item.kind === "CARD_THEME");
    expect(themes.length).toBeGreaterThan(2);
    for (const item of themes) {
      const [background, text] = item.preview ?? [];
      expect(contrastRatio(text, background), item.id).toBeGreaterThanOrEqual(4.5);
    }
  });
  // Un effet ou la Salle des coffres passe derrière le texte de la carte : son fond doit suffire, même sur du blanc.
  it("texte de la carte d'identité : son fond garde 4,5:1 sur le pire cas (blanc)", () => {
    const [, r, g, b, a] = css.match(/:has\(> \.pc-layer\)\) > p \{[^}]*background: rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/)!.map(Number);
    const worst = "#" + [r, g, b].map((v) => Math.round(v! * a! + 255 * (1 - a!)).toString(16).padStart(2, "0")).join("");
    expect(contrastRatio("#e5eafa", worst)).toBeGreaterThanOrEqual(4.5);
  });

  it("calcule le contraste WCAG (noir/blanc = 21:1)", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
  });
  it("retrouve dans le CSS les couleurs d'aperçu des pseudos", () => {
    for (const item of PROFILE_COSMETICS.filter((entry) => entry.kind === "NAME_STYLE")) {
      for (const color of item.preview ?? []) expect(css.toLowerCase(), item.id).toContain(color);
    }
  });
});

describe("règles gagnées", () => {
  it("n'attribue rien à un membre sans progression", () => {
    expect(earnedKeysFor(none)).toEqual([]);
  });
  it("attribue par étages, sans jamais regarder l'XP", () => {
    expect(earnedKeysFor({ ...none, floors: BigInt(10) })).toEqual(expect.arrayContaining(["card-tower", "ptitle-climber"]));
    expect(earnedKeysFor({ ...none, floors: 9 })).toEqual([]);
    expect(earnedKeysFor({ ...none, floors: BigInt(30) })).toContain("fx-flames-ranker");
  });
  it("Ranker atteint aussi par High Ranker ; Irrégulier à partir du centième étage", () => {
    expect(earnedKeysFor({ ...none, grade: "Ranker" })).toContain("name-gold");
    expect(earnedKeysFor({ ...none, grade: "Ranker" })).not.toContain("name-crimson");
    const high = earnedKeysFor({ ...none, grade: "High Ranker" });
    expect(high).toEqual(expect.arrayContaining(["name-gold", "name-crimson"]));
    expect(high).not.toContain("name-violet");
    expect(earnedKeysFor({ ...none, grade: "Irrégulier" })).toContain("name-violet");
  });
  it("attribue par saisons, tournois et défis", () => {
    expect(earnedKeysFor({ ...none, seasonsCompleted: 1 })).toContain("banner-season");
    expect(earnedKeysFor({ ...none, seasonsCompleted: 2 })).toContain("ptitle-veteran");
    expect(earnedKeysFor({ ...none, tournamentWins: 1 })).toContain("frame-champion");
    expect(earnedKeysFor({ ...none, tournamentWins: 3 })).toContain("ptitle-champion");
    expect(earnedKeysFor({ ...none, challengesValidated: 5 })).toContain("ptitle-challenger");
  });
  it("attribue par albums complétés, seulement quand ce nombre est fourni", () => {
    expect(earnedKeysFor({ ...none, completedAlbums: 1 })).toEqual(["aura-poussiere-cosmique", "ptitle-album"]);
    expect(earnedKeysFor({ ...none, completedAlbums: 0 })).toEqual([]);
  });
  it("ne distribue jamais les exclusifs boosters ni les éléments de boutique", () => {
    const all = earnedKeysFor({ floors: BigInt(10_000), grade: "High Ranker", seasonsCompleted: 50, tournamentWins: 50, challengesValidated: 500 });
    for (const key of all) expect(getProfileCosmetic(key)?.acquisition.mode).toBe("EARNED");
  });
});

describe("vitrine de badges", () => {
  it.each([
    [[], "ok"], [["a", "b"], "too_few"], [["a", "b", "c"], "ok"], [["a", "b", "c", "d", "e", "f"], "ok"],
    [["a", "b", "c", "d", "e", "f", "g"], "too_many"], [["a", "a", "b"], "duplicate"],
  ] as const)("%j : %s", (ids, expected) => {
    expect(validateShowcaseSize(ids)).toBe(expected);
  });
});

describe("CSS : légèreté et mouvement", () => {
  it("coupe les animations pour le spectateur (préférence) et pour prefers-reduced-motion", () => {
    expect(css).toContain('[data-pc-effects="off"]');
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain("@media (forced-colors: active)");
    expect(css).toMatch(/\[data-pc-effects="off"\] \.pc-layer:not\(\.pc-layer-art\) \{ display: none; \}/);
  });
  it("n'anime que transform, opacity, background-position et box-shadow (pas de filtre ni de flou)", () => {
    expect(css).not.toMatch(/filter:|backdrop-filter|blur\(/);
    const keyframes = keyframeBodies(css);
    expect(keyframes.length).toBeGreaterThan(8);
    for (const body of keyframes) {
      const props = [...body.matchAll(/([a-z-]+):/g)].map((match) => match[1]);
      for (const prop of props) expect(["transform", "opacity", "background-position", "box-shadow"], prop).toContain(prop);
    }
  });
  it("ne charge aucune ressource externe", () => {
    expect(css).not.toMatch(/url\(|@import/);
  });
});
