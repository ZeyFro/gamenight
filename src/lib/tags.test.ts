import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/appearance";
import { tagColor } from "@/lib/tags";

// Un nom par couleur de la palette.
const NAMES = ["Arcade", "FPS", "Compétitif", "Course", "Chill", "Coop", "Stratégie", "MMO"];
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (values: number[]) => `#${values.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const mix = (color: string, over: string, share: number) => toHex(channels(color).map((v, i) => v * share + channels(over)[i] * (1 - share)));

describe("étiquettes de jeu en mode clair", () => {
  const rule = readFileSync("src/app/v5.css", "utf8").match(/html\.gn-v5\[data-gn-mode="light"\] \.gn-tag \{ color: color-mix\(in srgb, var\(--tag\) (\d+)%, #000\)/);

  it("couvre les 8 couleurs de la palette", () => {
    expect(new Set(NAMES.map(tagColor)).size).toBe(8);
  });

  it.each(NAMES)("%s : au moins 4,5:1 sur les fonds clairs", (name) => {
    expect(rule, "règle .gn-tag du mode clair").not.toBeNull();
    const color = tagColor(name);
    const text = mix(color, "#000000", Number(rule![1]) / 100);
    // Fond le plus foncé derrière une étiquette : la couleur à 20 % sur la surface claire la plus soutenue.
    for (const surface of ["#ffffff", "#f3f4fc", "#eceaf7"]) expect(contrastRatio(text, mix(color, surface, 0.2))).toBeGreaterThanOrEqual(4.5);
  });
});
