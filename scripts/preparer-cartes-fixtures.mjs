// Faux dossier de jeu (images générées) pour les tests et les essais locaux : `node scripts/preparer-cartes-fixtures.mjs <dossier>`.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

export const FULL_GAME = { Commune: 14, Rare: 8, "Épique": 4, "Légendaire": 3, Mythique: 1 };
const COLORS = { Commune: "#59617a", Rare: "#1a56c0", "Épique": "#6b2fb8", "Légendaire": "#b8660f", Mythique: "#b0182b", Sommet: "#1d7a6b" };

/** Images PNG 800 × 1120 toutes différentes et leur tableau. `distribution` : nombre de cartes par rareté. */
export async function fakeGame(folder, distribution = FULL_GAME) {
  mkdirSync(folder, { recursive: true });
  const rarities = Object.entries(distribution).flatMap(([rarity, count]) => Array(count).fill(rarity));
  for (const [index, rarity] of rarities.entries()) {
    const number = index + 1;
    const art = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1120"><rect x="8" y="8" width="784" height="1104" rx="52" fill="${COLORS[rarity]}" stroke="#fff" stroke-width="16"/><text x="400" y="560" font-size="240" text-anchor="middle" fill="#fff">${number}</text><text x="400" y="900" font-size="70" text-anchor="middle" fill="#fff">CARTE FICTIVE ${number}</text></svg>`;
    await sharp(Buffer.from(art)).png().toFile(join(folder, `${String(number).padStart(2, "0")}.png`));
  }
  const lines = rarities.map((rarity, index) => `${index + 1};Carte ${index + 1};${rarity};Citation ${index + 1};Dessin ${index + 1}`);
  writeFileSync(join(folder, "cartes.csv"), `numéro;nom;rareté;citation;description\n${lines.join("\n")}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await fakeGame(resolve(process.argv[2]));
