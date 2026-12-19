import { afterEach, describe, expect, it, vi } from "vitest";
import {
  checkTowerProofImage, parseTowerProofImages, TOWER_PROOF_IMAGE_MAX_BYTES, towerProofImageUrl, verifyTowerProofImageSignature,
} from "./tower-proof-images-shared";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0]);
const MP4 = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]);

afterEach(() => vi.unstubAllEnvs());

describe("images de preuve Tower : contrôle du fichier", () => {
  it("accepte une vraie image dans la limite de taille", () => {
    expect(checkTowerProofImage(PNG, 1000)).toEqual({ ok: true, mime: "image/png" });
    expect(checkTowerProofImage(PNG, TOWER_PROOF_IMAGE_MAX_BYTES)).toEqual({ ok: true, mime: "image/png" });
  });
  it("refuse le vide, le trop lourd, la vidéo et tout contenu qui n'est pas une image", () => {
    expect(checkTowerProofImage(PNG, 0)).toEqual({ ok: false, reason: "EMPTY" });
    expect(checkTowerProofImage(PNG, TOWER_PROOF_IMAGE_MAX_BYTES + 1)).toEqual({ ok: false, reason: "TOO_BIG" });
    expect(checkTowerProofImage(MP4, 1000)).toEqual({ ok: false, reason: "NOT_IMAGE" });
    expect(checkTowerProofImage(new Uint8Array([0x4d, 0x5a, 0x90, 0]), 1000)).toEqual({ ok: false, reason: "NOT_IMAGE" });
  });
  it("lit la colonne JSON sans jamais lever et plafonne à 3", () => {
    const image = { path: "p", mime: "image/png", size: 1 };
    expect(parseTowerProofImages(null)).toEqual([]);
    expect(parseTowerProofImages("x")).toEqual([]);
    expect(parseTowerProofImages([{ path: "p", mime: "video/mp4", size: 1 }])).toEqual([]);
    expect(parseTowerProofImages([image, image, image, image])).toHaveLength(3);
  });
});

describe("images de preuve Tower : lien signé pour Discord", () => {
  it("signe par communauté, défi et rang ; une signature d'un autre jeton ou sans secret est refusée", () => {
    vi.stubEnv("AUTH_SECRET", "tower-proof-test-secret-0123456789");
    const link = towerProofImageUrl("https://exemple.test", "c1", "a1", 0);
    const signature = new URL(link ?? "").searchParams.get("s");
    expect(link).toMatch(/^https:\/\/exemple\.test\/api\/tower\/proof-image\/c1\/a1\/0\?s=/);
    expect(verifyTowerProofImageSignature("c1", "a1", 0, signature)).toBe(true);
    expect(verifyTowerProofImageSignature("c2", "a1", 0, signature)).toBe(false);
    expect(verifyTowerProofImageSignature("c1", "a1", 1, signature)).toBe(false);
    expect(verifyTowerProofImageSignature("c1", "a1", 0, null)).toBe(false);
    vi.stubEnv("AUTH_SECRET", "");
    expect(towerProofImageUrl("https://exemple.test", "c1", "a1", 0)).toBeNull();
    expect(verifyTowerProofImageSignature("c1", "a1", 0, signature)).toBe(false);
    expect(towerProofImageUrl(null, "c1", "a1", 0)).toBeNull();
  });
});
