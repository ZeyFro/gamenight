import * as blob from "@vercel/blob";
import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat, statfs, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { isLocalMedia, localMediaPathname, localMediaUrl } from "@/lib/media-url";
import { assertWritable } from "@/lib/read-only";

/**
 * SEUL accès aux fichiers déposés par les membres (bannières publiques ; photos de soirée et preuves privées). Même forme que
 * `@vercel/blob`, pour les mêmes appels :
 * - `MEDIA_DIR` posé (serveur maison) : fichiers sur le disque, `public/` et `private/`, sans aucun jeton ;
 * - absent (Vercel) : `@vercel/blob`, inchangé.
 * Rien ici ne vérifie de droit : les fichiers privés ne sortent que par leurs routes, qui contrôlent l'accès.
 */

/** Sous ce reste de disque, plus aucun dépôt : la base et les sauvegardes passent avant les images. */
export const MEDIA_MIN_FREE_BYTES = 5 * 1024 ** 3;

const root = () => path.resolve(process.env.MEDIA_DIR!);
const SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,190}$/;

/** Jeton du stockage privé, ou une valeur factice sur le disque : vide = stockage indisponible. */
export function privateMediaToken(): string | undefined {
  return isLocalMedia() ? "local" : process.env.SESSION_MEDIA_BLOB_TOKEN;
}
export function publicMediaReady(): boolean {
  return isLocalMedia() || Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

/** Chemin sur le disque ; lève pour tout nom qui sortirait du dossier. */
function fileOf(area: "public" | "private", pathname: string): string {
  const parts = pathname.split("/");
  if (parts.length > 8 || !parts.every((part) => SEGMENT.test(part))) throw new Error("Nom de fichier refusé");
  return path.join(root(), area, ...parts);
}
const areaOf = (options?: { token?: string }) => (options?.token ? "private" : "public") as "public" | "private";
/** Un fichier public est désigné par son adresse, un privé par son chemin. */
function pathnameOf(value: string): string {
  if (!value.includes("://")) return value;
  const pathname = localMediaPathname(value);
  if (pathname === null) throw new Error("Adresse hors du stockage");
  return pathname;
}

export async function put(pathname: string, body: File, options: Parameters<typeof blob.put>[2]): Promise<{ url: string; pathname: string }> {
  assertWritable("fichier"); // en plus du contrôle de chaque appelant
  if (!isLocalMedia()) return blob.put(pathname, body, options);
  const extension = path.posix.extname(pathname);
  const name = options.addRandomSuffix ? `${pathname.slice(0, pathname.length - extension.length)}-${randomBytes(16).toString("hex")}${extension}` : pathname;
  const target = fileOf(options.access === "public" ? "public" : "private", name);
  const directory = path.dirname(target);
  await mkdir(directory, { recursive: true, mode: 0o750 });
  const disk = await statfs(directory);
  if (disk.bavail * disk.bsize < MEDIA_MIN_FREE_BYTES) throw new Error("Disque presque plein : dépôt refusé");
  // Écrit à côté puis renommé : une coupure ne laisse jamais un fichier à moitié écrit sous son vrai nom.
  const partial = `${target}.${randomBytes(6).toString("hex")}.partiel`;
  try {
    await writeFile(partial, new Uint8Array(await body.arrayBuffer()), { mode: 0o640, flag: "wx" });
    await rename(partial, target);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
  return { url: options.access === "public" ? localMediaUrl(name) : "", pathname: name };
}

export async function get(pathname: string, options: Parameters<typeof blob.get>[1]): Promise<{ statusCode: number; stream: ReadableStream<Uint8Array> } | null> {
  if (!isLocalMedia()) {
    const found = await blob.get(pathname, options);
    return found && found.statusCode === 200 ? { statusCode: 200, stream: found.stream } : null;
  }
  const file = fileOf(options.access === "public" ? "public" : "private", pathnameOf(pathname));
  if (!(await stat(file).catch(() => null))?.isFile()) return null;
  return { statusCode: 200, stream: Readable.toWeb(createReadStream(file)) as ReadableStream<Uint8Array> };
}

export async function del(target: string | string[], options?: { token?: string; abortSignal?: AbortSignal }): Promise<void> {
  assertWritable("fichier");
  if (!isLocalMedia()) return blob.del(target, options);
  for (const value of [target].flat()) await rm(fileOf(areaOf(options), pathnameOf(value)), { force: true });
}

/** Lève si le fichier public n'existe pas dans NOTRE stockage. */
export async function head(url: string): Promise<unknown> {
  if (!isLocalMedia()) return blob.head(url);
  const found = await stat(fileOf("public", pathnameOf(url)));
  if (!found.isFile()) throw new Error("Fichier absent");
  return found;
}

/** Adresses des fichiers publics dont le chemin commence par `prefix` (le préfixe peut couper un nom, comme chez Vercel). */
export async function listPublicUrls(prefix: string, abortSignal?: () => AbortSignal): Promise<string[]> {
  if (!isLocalMedia()) {
    const urls: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await blob.list({ prefix, cursor, abortSignal: abortSignal?.() });
      urls.push(...page.blobs.map((entry) => entry.url));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return urls;
  }
  const base = path.join(root(), "public");
  const parent = path.posix.dirname(prefix);
  const directory = parent === "." ? base : fileOf("public", parent);
  const entries = await readdir(directory, { recursive: true, withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  return entries.filter((entry) => entry.isFile() && !entry.name.endsWith(".partiel"))
    .map((entry) => path.relative(base, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"))
    .filter((name) => name.startsWith(prefix)).map(localMediaUrl);
}
