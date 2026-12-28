import { NextResponse } from "next/server";
import { get } from "@/lib/media-store";
import { isLocalMedia } from "@/lib/media-url";

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

/**
 * Bannières publiques gardées sur le serveur maison (`MEDIA_DIR`), comme chez Vercel Blob : adresse impossible à deviner (suffixe
 * aléatoire), sans session. Rien d'autre que `banners/` et ces quatre types n'en sort ; les fichiers privés ont leurs propres routes.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ chemin: string[] }> }) {
  const { chemin } = await params;
  const type = TYPES[chemin.at(-1)?.split(".").pop() ?? ""];
  if (!isLocalMedia() || chemin[0] !== "banners" || !type) return new NextResponse(null, { status: 404 });
  const file = await get(chemin.join("/"), { access: "public" }).catch(() => null);
  if (!file) return new NextResponse(null, { status: 404 });
  return new NextResponse(file.stream, {
    headers: { "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" },
  });
}
