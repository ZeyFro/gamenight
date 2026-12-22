import { crc32, deflateSync } from "node:zlib";

/** Petites images animées fabriquées octet par octet pour les tests (aucun réseau, aucun fichier binaire versionné). */
type Rgb = [number, number, number];
export type GifFrame = { x?: number; y?: number; width: number; height: number; pixels: number[]; localTable?: Rgb[]; transparent?: number };

const u16 = (value: number) => [value & 255, value >> 8];
const table = (colors: Rgb[]) => [0, 1, 2, 3].flatMap((index) => colors[index] ?? [0, 0, 0]);

/** LZW à 2 bits par pixel ; un code « clear » toutes les 2 valeurs garde des codes de 3 bits. */
function lzw(pixels: number[]): number[] {
  const codes = pixels.flatMap((pixel, index) => (index % 2 === 0 ? [4, pixel] : [pixel]));
  codes.push(5);
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const code of codes) {
    buffer |= code << bits;
    bits += 3;
    while (bits >= 8) {
      bytes.push(buffer & 255);
      buffer >>= 8;
      bits -= 8;
    }
  }
  if (bits > 0) bytes.push(buffer);
  return bytes;
}

export function buildGif({ width, height, globalTable, frames }: { width: number; height: number; globalTable?: Rgb[]; frames: GifFrame[] }): Uint8Array {
  const out = [..."GIF89a"].map((char) => char.charCodeAt(0));
  out.push(...u16(width), ...u16(height), globalTable ? 0x81 : 0, 0, 0, ...(globalTable ? table(globalTable) : []));
  if (frames.length > 1) out.push(0x21, 0xff, 11, ...[..."NETSCAPE2.0"].map((char) => char.charCodeAt(0)), 3, 1, 0, 0, 0);
  for (const frame of frames) {
    if (frames.length > 1 || frame.transparent !== undefined) {
      out.push(0x21, 0xf9, 4, 0x04 | (frame.transparent === undefined ? 0 : 1), 10, 0, frame.transparent ?? 0, 0);
    }
    out.push(0x2c, ...u16(frame.x ?? 0), ...u16(frame.y ?? 0), ...u16(frame.width), ...u16(frame.height), frame.localTable ? 0x81 : 0);
    if (frame.localTable) out.push(...table(frame.localTable));
    const data = lzw(frame.pixels);
    out.push(2, data.length, ...data, 0);
  }
  out.push(0x3b);
  return Uint8Array.from(out);
}

/** GIF animé de 4×2 pixels, 2 images, table globale. `seed` change les couleurs, donc le fichier. */
export function animatedGif(seed = 0): Uint8Array {
  return buildGif({
    width: 4, height: 2, globalTable: [[255, seed, 0], [0, 255, seed], [seed, 0, 255], [9, 9, 9]],
    frames: [{ width: 4, height: 2, pixels: [0, 1, 2, 3, 3, 2, 1, 0] }, { width: 4, height: 2, pixels: [3, 3, 3, 3, 1, 1, 1, 1] }],
  });
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([size, body, sum]);
}

const words = (...values: number[]) => {
  const out = Buffer.alloc(values.length * 4);
  values.forEach((value, index) => out.writeUInt32BE(value, index * 4));
  return out;
};

/** PNG gris de 2×2 pixels ; `animated` y ajoute une seconde image (APNG). */
export function buildPng(animated: boolean): Uint8Array {
  const control = (sequence: number) => pngChunk("fcTL", Buffer.concat([words(sequence, 2, 2, 0, 0), Buffer.from([0, 10, 0, 100, 0, 0])]));
  const image = (gray: number) => deflateSync(Buffer.from([0, gray, gray, 0, gray, gray]));
  return new Uint8Array(Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", Buffer.concat([words(2, 2), Buffer.from([8, 0, 0, 0, 0])])),
    ...(animated ? [pngChunk("acTL", words(2, 0)), control(0)] : []),
    pngChunk("IDAT", image(40)),
    ...(animated ? [control(1), pngChunk("fdAT", Buffer.concat([words(2), image(200)]))] : []),
    pngChunk("IEND", Buffer.alloc(0)),
  ]));
}
