import { EXTERNAL_UPLOAD_TIMEOUT_MS } from "@/lib/external-timeout";
import { privateMediaToken, put } from "@/lib/media-store";
import { deleteSessionGalleryBlobs } from "@/lib/session-gallery";
import { logger } from "@/lib/logger";
import { registerTowerProofImage, registerPrecheck, unregisterTowerProofImage } from "@/lib/tower-challenges";
import { checkTowerProofImage, type TowerProofImage } from "@/lib/tower-proof-images-shared";
import { assertWritable } from "@/lib/read-only";

/** Écritures et envois des images de preuve (voir `tower-proof-images-shared.ts` pour les règles et constantes). */
export type AddTowerProofImageResult =
  | { status: "ADDED"; images: TowerProofImage[] }
  | { status: "EMPTY" | "TOO_BIG" | "NOT_IMAGE" | "FULL" | "UNAVAILABLE" | "CLOSED" | "STORAGE" | "FAILED" };

/**
 * Ajoute UNE image : contrôle du fichier, envoi dans le Blob privé, puis enregistrement sous verrou. Une image envoyée mais non
 * enregistrée (4e image, droit perdu, base en échec) est supprimée du Blob aussitôt.
 */
export async function addTowerProofImage(input: { communityId: string; userId: string; attemptId: string; file: File }): Promise<AddTowerProofImageResult> {
  const { file } = input;
  const check = checkTowerProofImage(new Uint8Array(await file.slice(0, 16).arrayBuffer()), file.size);
  if (!check.ok) return { status: check.reason };
  const token = privateMediaToken();
  if (!token) return { status: "STORAGE" };
  // Refus rapide de la 4e image AVANT l'envoi (le décompte définitif est refait sous verrou).
  const pre = await registerPrecheck(input);
  if (pre) return { status: pre };
  const path = `tower-proofs/${input.communityId}/${input.attemptId}/${crypto.randomUUID()}`;
  let blobPath: string;
  try {
    assertWritable("fichier");
    const blob = await put(path, file, { abortSignal: AbortSignal.timeout(EXTERNAL_UPLOAD_TIMEOUT_MS), access: "private", token, contentType: check.mime, addRandomSuffix: false });
    blobPath = blob.pathname;
  } catch (error) {
    logger.warn("tower-proof-images", "Envoi Blob impossible.", { errorType: error instanceof Error ? error.name : "unknown" });
    return { status: "STORAGE" };
  }
  try {
    const registered = await registerTowerProofImage({ ...input, image: { path: blobPath, mime: check.mime, size: file.size } });
    if (registered.status === "ADDED") return registered;
    await deleteSessionGalleryBlobs([blobPath]);
    return { status: registered.status };
  } catch {
    await deleteSessionGalleryBlobs([blobPath]);
    return { status: "FAILED" };
  }
}


/** Retire une image avant l'envoi de la preuve : la ligne d'abord, puis le fichier Blob. */
export async function removeTowerProofImage(input: { communityId: string; userId: string; attemptId: string; path: string }) {
  const result = await unregisterTowerProofImage(input);
  if (result.status === "REMOVED") await deleteSessionGalleryBlobs([input.path]);
  return result;
}
