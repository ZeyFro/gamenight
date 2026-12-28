import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const blob = vi.hoisted(() => ({ put: vi.fn(), get: vi.fn(), del: vi.fn(), head: vi.fn(), list: vi.fn() }));
vi.mock("@vercel/blob", () => blob);

import { GET } from "@/app/media/[...chemin]/route";
import { canDeleteBannerBlob, safelyDeleteOldBannerBlob } from "@/lib/banner-blob";
import { findBannerUrlProblem } from "@/lib/banner-url";
import { del, get, head, listPublicUrls, privateMediaToken, publicMediaReady, put } from "@/lib/media-store";

const file = (text = "image") => new File([text], "x");
const read = async (pathname: string, access: "public" | "private") => {
  const found = await get(pathname, { access });
  return found && new Response(found.stream).text();
};
const page = (...chemin: string[]) => GET(new Request("https://gn.test/media"), { params: Promise.resolve({ chemin }) });
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "gn-images-"));
  vi.stubEnv("MEDIA_DIR", dir);
  vi.stubEnv("AUTH_URL", "https://gn.test");
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
  vi.stubEnv("SESSION_MEDIA_BLOB_TOKEN", "");
});
afterEach(async () => {
  for (const call of Object.values(blob)) expect(call).not.toHaveBeenCalled();
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

const banner = (userId = "u1", extension = "gif") =>
  put(`banners/${userId}/1.${extension}`, file(), { access: "public", addRandomSuffix: true, contentType: "image/gif" });

describe("images gardées sur le serveur (MEDIA_DIR)", () => {
  it("fonctionne sans aucun jeton Vercel", () => {
    expect(publicMediaReady()).toBe(true);
    expect(privateMediaToken()).toBeTruthy();
  });

  it("bannière : adresse du site, impossible à deviner, servie, acceptée et supprimable par son seul propriétaire", async () => {
    const saved = await banner();
    expect(saved.url).toMatch(/^https:\/\/gn\.test\/media\/banners\/u1\/1-[0-9a-f]{32}\.gif$/);
    expect(findBannerUrlProblem(saved.url)).toBeNull();
    const response = await page(...saved.pathname.split("/"));
    expect([response.status, response.headers.get("content-type"), await response.text()]).toEqual([200, "image/gif", "image"]);
    expect(canDeleteBannerBlob(saved.url, "u2")).toBe(false);
    await safelyDeleteOldBannerBlob(saved.url, "", "u2");
    expect(await read(saved.pathname, "public")).toBe("image");
    await safelyDeleteOldBannerBlob(saved.url, "", "u1");
    expect(await read(saved.pathname, "public")).toBeNull();
    expect((await page(...saved.pathname.split("/"))).status).toBe(404);
    await expect(head(saved.url)).rejects.toThrow();
  });

  it("photo privée : jamais par l'adresse publique, supprimée par son chemin", async () => {
    const saved = await put("sessions/s1/photo", file("secret"), { access: "private", token: "local" });
    expect(saved).toEqual({ url: "", pathname: "sessions/s1/photo" });
    expect(await read("sessions/s1/photo", "private")).toBe("secret");
    expect(await read("sessions/s1/photo", "public")).toBeNull();
    expect((await page("sessions", "s1", "photo")).status).toBe(404);
    expect((await page("..", "private", "sessions", "s1", "photo")).status).toBe(404);
    await del(["sessions/s1/photo", "sessions/s1/deja-parti"], { token: "local" });
    expect(await read("sessions/s1/photo", "private")).toBeNull();
  });

  it("refuse tout nom qui sort du dossier, et toute adresse d'un autre site", async () => {
    for (const name of ["../x", "a/../../x", "/etc/passwd", "a//b", "a/./b", "a\\b", "a/%2e%2e/b", "a\0b", ""]) {
      await expect(put(name, file(), { access: "private", token: "local" })).rejects.toThrow();
      await expect(get(name, { access: "private" })).rejects.toThrow();
      await expect(del(name, { token: "local" })).rejects.toThrow();
    }
    await expect(del("https://ailleurs.test/media/banners/u1/1.gif")).rejects.toThrow();
    expect(findBannerUrlProblem("https://gn.test/profil")).not.toBeNull();
    expect(await readdir(dir)).toEqual([]);
  });

  it("liste par préfixe, ancien format compris, sans les restes d'une écriture coupée", async () => {
    const mine = await banner("u1");
    await banner("u10");
    const old = await put("banners/u1-5.png", file(), { access: "public" });
    await writeFile(path.join(dir, "public/banners/u1/2.gif.abc.partiel"), "x");
    expect((await listPublicUrls("banners/u1/")).sort()).toEqual([mine.url]);
    expect((await listPublicUrls("banners/u1-")).sort()).toEqual([old.url]);
    expect(await listPublicUrls("banners/personne/")).toEqual([]);
  });

  it("n'expose ni autre dossier, ni autre type, et ne laisse aucun fichier lisible par tous", async () => {
    await put("banners/u1/a.html", file(), { access: "public" });
    const autre = await put("autre/a.png", file(), { access: "public" });
    expect((await page("banners", "u1", "a.html")).status).toBe(404);
    expect((await page(...autre.pathname.split("/"))).status).toBe(404);
    expect((await stat(path.join(dir, "public/autre/a.png"))).mode & 0o007).toBe(0);
  });

  it("route éteinte sans MEDIA_DIR (Vercel)", async () => {
    vi.stubEnv("MEDIA_DIR", "");
    expect((await page("banners", "u1", "a.png")).status).toBe(404);
    expect(privateMediaToken()).toBeFalsy();
    expect(publicMediaReady()).toBe(false);
  });
});
