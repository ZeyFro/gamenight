import sharp from "sharp"; // présent par Next ; sert ici de décodeur indépendant, jamais dans l'application
import { describe, expect, it } from "vitest";
import { BannerStillError, toStillBanner } from "./banner-still";
import { animatedGif, buildGif, buildPng } from "./banner-still-fixtures";

const firstImage = (bytes: Uint8Array) => sharp(bytes, { page: 0 }).ensureAlpha().raw().toBuffer();
const pageCount = async (bytes: Uint8Array) => (await sharp(bytes, { animated: true }).metadata()).pages ?? 1;
const has = (bytes: Uint8Array, text: string) => Buffer.from(bytes).includes(Buffer.from(text, "latin1"));

async function expectSameFirstImage(source: Uint8Array) {
  const before = source.slice();
  expect(await pageCount(source)).toBeGreaterThan(1);
  const still = toStillBanner(source).bytes;
  expect(await pageCount(still)).toBe(1);
  expect((await firstImage(still)).equals(await firstImage(source))).toBe(true);
  expect(Buffer.from(source).equals(Buffer.from(before))).toBe(true); // l'original n'est pas touché
  return still;
}

describe("GIF", () => {
  it("garde la première image, pixels identiques", async () => {
    const still = await expectSameFirstImage(animatedGif());
    expect(has(still, "NETSCAPE")).toBe(false);
    expect([...(await firstImage(still)).subarray(0, 4)]).toEqual([255, 0, 0, 255]);
  });

  it("garde une table de couleurs locale (sans table globale)", async () => {
    const still = await expectSameFirstImage(buildGif({ width: 2, height: 1, frames: [
      { width: 2, height: 1, pixels: [0, 1], localTable: [[1, 2, 3], [4, 5, 6]] },
      { width: 2, height: 1, pixels: [1, 0], localTable: [[200, 2, 3], [4, 200, 6]] },
    ] }));
    expect([...(await firstImage(still))]).toEqual([1, 2, 3, 255, 4, 5, 6, 255]);
  });

  it("garde la transparence et une première image décalée, plus petite que le canevas", async () => {
    const still = await expectSameFirstImage(buildGif({ width: 4, height: 3, globalTable: [[255, 0, 0], [0, 255, 0]], frames: [
      { x: 1, y: 1, width: 2, height: 1, pixels: [0, 1], transparent: 1 },
      { width: 4, height: 3, pixels: Array(12).fill(0) },
    ] }));
    const pixels = await firstImage(still);
    const alphaAt = (x: number, y: number) => pixels[(y * 4 + x) * 4 + 3];
    expect([alphaAt(0, 0), alphaAt(1, 1), alphaAt(2, 1)]).toEqual([0, 255, 0]);
  });

  it("garde les pixels d'un GIF réaliste (600×200, 8 images)", async () => {
    const [width, height, frames] = [600, 200, 8];
    const raw = Buffer.alloc(width * height * frames * 3);
    for (let i = 0; i < width * height * frames; i += 1) raw.set([(i * 7) % 256, (i >> 8) % 256, (i >> 13) % 256], i * 3);
    const gif = new Uint8Array(await sharp(raw, { raw: { width, height: height * frames, channels: 3, pageHeight: height } }).gif().toBuffer());
    const still = await expectSameFirstImage(gif);
    expect(still.length).toBeLessThan(gif.length / 2);
  });

  it("renvoie tel quel un GIF déjà fixe", () => {
    const gif = buildGif({ width: 1, height: 1, globalTable: [[1, 2, 3]], frames: [{ width: 1, height: 1, pixels: [0] }] });
    expect(toStillBanner(gif).bytes).toBe(gif);
  });

  it("GIF abîmé : refuse TOUTE coupure, jamais une sortie partielle", () => {
    const gif = animatedGif();
    for (let length = 6; length < gif.length; length += 1) {
      expect(() => toStillBanner(gif.slice(0, length)), `coupé à ${length}`).toThrow(BannerStillError);
    }
  });

  it("GIF abîmé : refuse un bloc inconnu, une image vide et une taille nulle", () => {
    const base = { width: 1, height: 1, globalTable: [[1, 2, 3] as [number, number, number]] };
    const gif = buildGif({ ...base, frames: [{ width: 1, height: 1, pixels: [0] }] });
    const unknownBlock = gif.slice();
    unknownBlock[25] = 0x99;
    expect(() => toStillBanner(unknownBlock)).toThrow(BannerStillError);
    expect(() => toStillBanner(buildGif({ ...base, frames: [{ width: 0, height: 1, pixels: [0] }] }))).toThrow(BannerStillError);
    expect(() => toStillBanner(Uint8Array.from([...gif.slice(0, 25), 0x3b]))).toThrow(BannerStillError);
  });
});

describe("PNG", () => {
  it("APNG : retire l'animation, garde l'image par défaut", async () => {
    const source = buildPng(true);
    expect(has(source, "acTL")).toBe(true);
    const { mime, bytes } = toStillBanner(source);
    expect(mime).toBe("image/png");
    for (const type of ["acTL", "fcTL", "fdAT"]) expect(has(bytes, type)).toBe(false);
    expect(Buffer.from(bytes).equals(Buffer.from(buildPng(false)))).toBe(true);
    expect((await sharp(bytes).raw().toBuffer())[0]).toBe(40);
  });

  it("PNG fixe : tel quel ; PNG tronqué : refusé", () => {
    const png = buildPng(false);
    expect(toStillBanner(png).bytes).toBe(png);
    for (let length = 8; length < png.length; length += 1) expect(() => toStillBanner(png.slice(0, length))).toThrow(BannerStillError);
  });
});

// Morceaux d'image (`ALPH`, `VP8 `, `VP8L`) d'un WebP fixe, pour composer un WebP animé à la main.
function imageChunks(webp: Uint8Array): Buffer {
  const file = Buffer.from(webp);
  const parts: Buffer[] = [];
  for (let at = 12; at < file.length; ) {
    const size = file.readUInt32LE(at + 4);
    const end = at + 8 + size + (size & 1);
    if (["ALPH", "VP8 ", "VP8L"].includes(file.toString("latin1", at, at + 4))) parts.push(file.subarray(at, end));
    at = end;
  }
  return Buffer.concat(parts);
}
const u24 = (value: number) => [value & 255, (value >> 8) & 255, value >> 16];
const chunk = (type: string, data: Uint8Array) => {
  const size = Buffer.alloc(4);
  size.writeUInt32LE(data.length);
  return Buffer.concat([Buffer.from(type, "latin1"), size, data, Buffer.alloc(data.length & 1)]);
};
type WebpFrame = { x?: number; y?: number; width: number; height: number; image: Uint8Array };
function animatedWebp(width: number, height: number, frames: WebpFrame[]): Uint8Array {
  const body = Buffer.concat([
    Buffer.from("WEBP"),
    chunk("VP8X", Uint8Array.of(0x12, 0, 0, 0, ...u24(width - 1), ...u24(height - 1))),
    chunk("ANIM", Uint8Array.of(255, 255, 255, 255, 0, 0)),
    ...frames.map((frame) => chunk("ANMF", Buffer.concat([
      Uint8Array.of(...u24((frame.x ?? 0) / 2), ...u24((frame.y ?? 0) / 2), ...u24(frame.width - 1), ...u24(frame.height - 1), ...u24(100), 0),
      imageChunks(frame.image),
    ]))),
  ]);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length);
  return new Uint8Array(Buffer.concat([Buffer.from("RIFF"), size, body]));
}
async function webpImage(width: number, height: number, seed: number, alpha: boolean, lossless: boolean): Promise<Uint8Array> {
  const channels = alpha ? 4 : 3;
  const raw = Buffer.alloc(width * height * channels);
  for (let i = 0; i < width * height; i += 1) {
    raw.set([(i * 5 + seed) % 256, (i * 3) % 256, seed, ...(alpha ? [i % 256] : [])], i * channels);
  }
  return new Uint8Array(await sharp(raw, { raw: { width, height, channels } }).webp({ lossless }).toBuffer());
}
const vp8xFlags = (webp: Uint8Array) => webp[20];

describe("WebP animé", () => {
  it.each([
    ["VP8 sans transparence", false, false],
    ["VP8 avec ALPH", true, false],
    ["VP8L sans transparence", false, true],
    ["VP8L avec transparence", true, true],
  ])("%s : WebP fixe, sans bit d'animation, pixels identiques", async (_label, alpha, lossless) => {
    const [first, second] = [await webpImage(33, 17, 10, alpha, lossless), await webpImage(33, 17, 200, alpha, lossless)];
    const still = await expectSameFirstImage(animatedWebp(33, 17, [{ width: 33, height: 17, image: first }, { width: 33, height: 17, image: second }]));
    expect(vp8xFlags(still) & 0x02).toBe(0);
    expect(vp8xFlags(still) & 0x10).toBe(alpha ? 0x10 : 0);
    expect(has(still, "ANMF") || has(still, "ANIM")).toBe(false);
  });

  it("première image plus petite et décalée : une seule image, position et transparence autour conservées", async () => {
    const [first, second] = [await webpImage(8, 6, 10, false, true), await webpImage(20, 16, 200, false, true)];
    const still = await expectSameFirstImage(animatedWebp(20, 16, [{ x: 4, y: 6, width: 8, height: 6, image: first }, { width: 20, height: 16, image: second }]));
    expect(Buffer.from(still).toString("latin1").split("ANMF")).toHaveLength(2);
    const pixels = await firstImage(still);
    expect([pixels[3], pixels[(6 * 20 + 4) * 4 + 3]]).toEqual([0, 255]);
  });

  it("WebP produit par un encodeur réel", async () => {
    const raw = Buffer.alloc(60 * 20 * 5 * 3);
    for (let i = 0; i < raw.length; i += 1) raw[i] = (i * 31 + (i >> 9)) % 256;
    await expectSameFirstImage(new Uint8Array(await sharp(raw, { raw: { width: 60, height: 100, channels: 3, pageHeight: 20 } }).webp().toBuffer()));
  });

  it("tronqué ou incohérent : refusé ; fixe : tel quel", async () => {
    const image = await webpImage(8, 6, 10, true, false);
    expect(toStillBanner(image).bytes).toBe(image);
    const animated = animatedWebp(8, 6, [{ width: 8, height: 6, image }, { width: 8, height: 6, image }]);
    for (let length = 12; length < animated.length; length += 1) expect(() => toStillBanner(animated.slice(0, length))).toThrow(BannerStillError);
    expect(() => toStillBanner(animatedWebp(8, 6, [{ x: 4, width: 8, height: 6, image }]))).toThrow(BannerStillError); // hors du canevas
    expect(() => toStillBanner(animatedWebp(9, 9, [{ width: 9, height: 9, image }]))).toThrow(BannerStillError); // taille mensongère
    expect(() => toStillBanner(animatedWebp(8, 6, []))).toThrow(BannerStillError);
  });
});

describe("autres fichiers", () => {
  it("JPEG tel quel ; tout autre format refusé", () => {
    const jpeg = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 1, 2);
    expect(toStillBanner(jpeg)).toEqual({ mime: "image/jpeg", bytes: jpeg });
    for (const text of ["<svg xmlns='http://www.w3.org/2000/svg'/>", "<!doctype html>", "\0\0\0\x20ftypavis", ""]) {
      expect(() => toStillBanner(new TextEncoder().encode(text))).toThrow(BannerStillError);
    }
  });
});
