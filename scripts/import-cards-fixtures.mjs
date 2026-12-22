// Données FICTIVES des tests de scripts/import-cards.mjs : aucune vraie carte ni vraie image.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { EXPECTED_DISTRIBUTION } from "./import-cards-lib.mjs";

/** En-tête WebP minimal (VP8 avec perte, VP8L sans perte, VP8X étendu), complété à `size` octets. */
export function webp(format = "VP8", width = 800, height = 1120, size = 64) {
  const buffer = Buffer.alloc(size);
  buffer.write("RIFF", 0, "latin1");
  buffer.writeUInt32LE(size - 8, 4);
  buffer.write(`WEBP${format.padEnd(4)}`, 8, "latin1");
  buffer.writeUInt32LE(size - 20, 16);
  if (format === "VP8") {
    buffer.writeUIntBE(0x9d012a, 23, 3);
    buffer.writeUInt16LE(width, 26);
    buffer.writeUInt16LE(height, 28);
  } else if (format === "VP8L") {
    buffer[20] = 0x2f;
    buffer.writeUInt32LE((width - 1) | ((height - 1) << 14), 21);
  } else {
    buffer.writeUIntLE(width - 1, 24, 3);
    buffer.writeUIntLE(height - 1, 27, 3);
  }
  return buffer;
}

/** 30 cartes fictives, réparties comme le cahier. */
export function fakeCards() {
  const rarities = Object.entries(EXPECTED_DISTRIBUTION).flatMap(([rarity, count]) => Array(count).fill(rarity));
  return rarities.map((rarity, index) => {
    const code = `zz-${String(index + 1).padStart(3, "0")}`;
    return {
      code, name: `Carte fictive ${index + 1}`, rarity, set: "fictif", number: index + 1, quote: `Citation fictive ${index + 1}`,
      game: "Jeu fictif", image: `/cartes/fictif/${code}.webp`, imageAlt: `Description fictive ${index + 1}`, exclusive: false,
    };
  });
}

/** Écrit une image sous `publicDir`, au chemin public donné. */
export function writeImage(publicDir, image, content = webp()) {
  const path = join(publicDir, image);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}
