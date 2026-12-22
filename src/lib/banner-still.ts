import { detectBannerImageSignature, type BannerImageMime } from "@/lib/banner-blob";

/**
 * Image FIXE d'une bannière animée, sans réencodage ni dépendance : les octets compressés de la première image sont recopiés
 * tels quels, seule l'enveloppe du fichier change (les pixels sont donc identiques). Lecture seule, le tampon reçu n'est jamais
 * modifié. Un fichier illisible ou tronqué est REFUSÉ (`BannerStillError`) : jamais l'animation en repli.
 */
export class BannerStillError extends Error {
  constructor(readonly code: "UNSUPPORTED" | "CORRUPT") {
    super(code);
    this.name = "BannerStillError";
  }
}

export type StillBanner = { mime: BannerImageMime; bytes: Uint8Array };

const corrupt = () => new BannerStillError("CORRUPT");

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const ascii = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));

export function toStillBanner(bytes: Uint8Array): StillBanner {
  const mime = detectBannerImageSignature(bytes);
  switch (mime) {
    case "image/jpeg":
      return { mime, bytes }; // le format n'a pas d'animation
    case "image/gif":
      return { mime, bytes: stillGif(bytes) };
    case "image/png":
      return { mime, bytes: stillPng(bytes) };
    case "image/webp":
      return { mime, bytes: stillWebp(bytes) };
    default:
      throw new BannerStillError("UNSUPPORTED");
  }
}

// ---------------------------------------------------------------- GIF

/** Position qui suit une suite de sous-blocs (terminateur compris) ; `size` = octets de données. */
function skipGifSubBlocks(bytes: Uint8Array, start: number): { end: number; size: number } {
  let at = start;
  let size = 0;
  while (true) {
    if (at >= bytes.length) throw corrupt();
    const length = bytes[at];
    at += 1 + length;
    if (length === 0) return { end: at, size };
    size += length;
  }
}

/**
 * En-tête + table globale + dernier bloc de contrôle graphique (transparence) avant la première image + cette image (table locale
 * comprise) + fin de fichier. Tout le fichier est parcouru : une fin manquante est un fichier tronqué, donc refusé.
 */
function stillGif(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 13) throw corrupt();
  let at = 13;
  if (bytes[10] & 0x80) at += 3 * (2 << (bytes[10] & 7));
  const header = bytes.subarray(0, at);
  let control: Uint8Array | null = null;
  let image: Uint8Array | null = null;
  let afterImage = 0;

  while (true) {
    if (at >= bytes.length) throw corrupt();
    const start = at;
    const kind = bytes[at];
    if (kind === 0x3b) {
      if (!image) throw corrupt();
      // Une seule image et rien après : déjà fixe, renvoyé tel quel.
      if (start === afterImage && start === bytes.length - 1) return bytes;
      return concat([header, control ?? new Uint8Array(0), image, Uint8Array.of(0x3b)]);
    }
    if (kind === 0x21) {
      if (at + 2 > bytes.length) throw corrupt();
      at = skipGifSubBlocks(bytes, at + 2).end;
      if (bytes[start + 1] === 0xf9 && !image) {
        if (bytes[start + 2] !== 4 || at !== start + 8) throw corrupt();
        control = bytes.subarray(start, at);
      }
    } else if (kind === 0x2c) {
      if (at + 10 > bytes.length) throw corrupt();
      const width = bytes[at + 5] | (bytes[at + 6] << 8);
      const height = bytes[at + 7] | (bytes[at + 8] << 8);
      const flags = bytes[at + 9];
      at += 10;
      if (flags & 0x80) at += 3 * (2 << (flags & 7));
      if (at >= bytes.length) throw corrupt();
      const codeSize = bytes[at];
      const data = skipGifSubBlocks(bytes, at + 1);
      at = data.end;
      if (!image) {
        if (!width || !height || codeSize < 1 || codeSize > 8 || data.size === 0) throw corrupt();
        image = bytes.subarray(start, at);
        afterImage = at;
      }
    } else {
      throw corrupt();
    }
  }
}

// ---------------------------------------------------------------- PNG

const APNG_CHUNKS = new Set(["acTL", "fcTL", "fdAT"]);

/** APNG : sans `acTL`, `fcTL` ni `fdAT`, il reste un PNG ordinaire (son image par défaut, `IDAT`). */
function stillPng(bytes: Uint8Array): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let animated = false;
  let hasData = false;
  let at = 8;
  while (true) {
    if (at + 12 > bytes.length) throw corrupt();
    const end = at + 12 + view.getUint32(at);
    if (end > bytes.length) throw corrupt();
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (at === 8 && type !== "IHDR") throw corrupt();
    if (APNG_CHUNKS.has(type)) animated = true;
    else kept.push(bytes.subarray(at, end));
    if (type === "IDAT") hasData = true;
    at = end;
    if (type === "IEND") break;
  }
  if (!hasData) throw corrupt();
  return animated ? concat(kept) : bytes;
}

// ---------------------------------------------------------------- WebP

type RiffChunk = { type: string; data: Uint8Array };

function readRiffChunks(bytes: Uint8Array): RiffChunk[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: RiffChunk[] = [];
  let at = 0;
  while (at < bytes.length) {
    if (at + 8 > bytes.length) throw corrupt();
    const size = view.getUint32(at + 4, true);
    const end = at + 8 + size;
    if (end > bytes.length) throw corrupt();
    chunks.push({ type: String.fromCharCode(...bytes.subarray(at, at + 4)), data: bytes.subarray(at + 8, end) });
    at = end + (size & 1); // octet de bourrage des tailles impaires
  }
  return chunks;
}

const uint32 = (value: number) => Uint8Array.of(value & 255, (value >>> 8) & 255, (value >>> 16) & 255, (value >>> 24) & 255);

const riffChunk = (type: string, data: Uint8Array) =>
  concat([ascii(type), uint32(data.length), data, new Uint8Array(data.length & 1)]);

function webpFile(chunks: Uint8Array[]): Uint8Array {
  const body = concat([ascii("WEBP"), ...chunks]);
  return concat([ascii("RIFF"), uint32(body.length), body]);
}

const uint24At = (data: Uint8Array, at: number) => data[at] | (data[at + 1] << 8) | (data[at + 2] << 16);

/** Dimensions et transparence lues dans le flux compressé lui-même, `null` si l'en-tête est invalide. */
function bitstreamInfo({ type, data }: RiffChunk): { width: number; height: number; alpha: boolean } | null {
  if (type === "VP8 ") {
    if (data.length <= 10 || data[0] & 1 || data[3] !== 0x9d || data[4] !== 0x01 || data[5] !== 0x2a) return null;
    return { width: (data[6] | (data[7] << 8)) & 0x3fff, height: (data[8] | (data[9] << 8)) & 0x3fff, alpha: false };
  }
  if (data.length <= 5 || data[0] !== 0x2f) return null;
  return {
    width: 1 + (data[1] | ((data[2] & 0x3f) << 8)),
    height: 1 + ((data[2] >> 6) | (data[3] << 2) | ((data[4] & 0x0f) << 10)),
    alpha: (data[4] & 0x10) !== 0,
  };
}

/**
 * WebP animé : la première image (`ANMF`) devient un WebP fixe (`VP8X` sans le bit d'animation, profil couleur conservé).
 * Un WebP fixe ne sait pas décrire une image plus petite que son canevas ou décalée : dans ce seul cas, l'enveloppe animée est
 * gardée avec UNE image, la première ; il n'y a rien à animer et la position comme la transparence autour restent exactes.
 */
function stillWebp(bytes: Uint8Array): Uint8Array {
  const riffSize = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true) + 8;
  if (riffSize > bytes.length || riffSize < 20) throw corrupt();
  const chunks = readRiffChunks(bytes.subarray(12, riffSize));
  const header = chunks[0].type === "VP8X" ? chunks[0].data : null;
  const frame = chunks.find((chunk) => chunk.type === "ANMF")?.data;
  const animated = frame !== undefined || chunks.some((chunk) => chunk.type === "ANIM") || (header !== null && (header[0] & 0x02) !== 0);
  if (!animated) {
    const image = chunks.find((chunk) => chunk.type === "VP8 " || chunk.type === "VP8L");
    if (!image || !bitstreamInfo(image)) throw corrupt();
    return bytes;
  }
  if (!frame || frame.length < 24 || !header || header.length < 10) throw corrupt();

  const parts = readRiffChunks(frame.subarray(16));
  const imageIndex = parts.findIndex((chunk) => chunk.type === "VP8 " || chunk.type === "VP8L");
  const image = parts[imageIndex];
  const info = image && bitstreamInfo(image);
  const x = 2 * uint24At(frame, 0);
  const y = 2 * uint24At(frame, 3);
  const width = 1 + uint24At(frame, 6);
  const height = 1 + uint24At(frame, 9);
  const canvasWidth = 1 + uint24At(header, 4);
  const canvasHeight = 1 + uint24At(header, 7);
  if (!info || info.width !== width || info.height !== height || x + width > canvasWidth || y + height > canvasHeight) throw corrupt();

  // `ALPH` ne vaut que devant une image `VP8 ` ; les morceaux inconnus ne sont pas recopiés.
  const alpha = image.type === "VP8 " ? parts.slice(0, imageIndex).find((chunk) => chunk.type === "ALPH") : undefined;
  const pixels = [...(alpha ? [riffChunk("ALPH", alpha.data)] : []), riffChunk(image.type, image.data)];
  const profile = chunks.find((chunk) => chunk.type === "ICCP");
  const fullCanvas = width === canvasWidth && height === canvasHeight;

  const still = header.slice(0, 10);
  still[0] = (profile ? 0x20 : 0) | (alpha || info.alpha || !fullCanvas ? 0x10 : 0) | (fullCanvas ? 0 : 0x02);
  const envelope = [riffChunk("VP8X", still), ...(profile ? [riffChunk("ICCP", profile.data)] : [])];
  if (fullCanvas) return webpFile([...envelope, ...pixels]);
  // ANIM : fond transparent, une seule lecture.
  return webpFile([...envelope, riffChunk("ANIM", Uint8Array.of(0, 0, 0, 0, 1, 0)), riffChunk("ANMF", concat([frame.subarray(0, 16), ...pixels]))]);
}
