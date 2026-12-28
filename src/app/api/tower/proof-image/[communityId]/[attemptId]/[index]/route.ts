import { get, privateMediaToken } from "@/lib/media-store";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { scopedPrisma } from "@/lib/community-scoped-client";
import { parseTowerProofImages, TOWER_PROOF_IMAGE_MAX_BYTES, verifyTowerProofImageSignature } from "@/lib/tower-proof-images-shared";

const ID = /^[a-zA-Z0-9_-]{1,191}$/;
const notFound = () => new NextResponse(null, { status: 404 });

/**
 * Image d'une preuve de défi Tower (Blob privé). Deux accès :
 * - lien SIGNÉ (`?s=`), celui que le bot met dans le message de vote Discord (une preuve y est publique par construction) ;
 * - session d'un membre ACTIF de la communauté, ou de l'auteur lui-même avant l'envoi (aperçu de ses images).
 * Les images d'un défi encore « à réaliser » ne sortent jamais par un lien signé.
 */
export async function GET(request: Request, { params }: { params: Promise<{ communityId: string; attemptId: string; index: string }> }) {
  const { communityId, attemptId, index: rawIndex } = await params;
  const index = Number(rawIndex);
  if (!ID.test(communityId) || !ID.test(attemptId) || !Number.isInteger(index) || index < 0 || index > 2) return notFound();
  const token = privateMediaToken();
  if (!token) return notFound();
  const signed = verifyTowerProofImageSignature(communityId, attemptId, index, new URL(request.url).searchParams.get("s"));
  let viewerId: string | null = null;
  if (!signed) {
    const user = await getCurrentUser({ recordActivity: false });
    if (!user) return notFound();
    const member = await prisma.membership.findUnique({ where: { communityId_userId: { communityId, userId: user.id } }, select: { status: true } });
    if (member?.status !== "ACTIVE") return notFound();
    viewerId = user.id;
  }
  const scopedDb = scopedPrisma({ communityIds: [communityId], includesDefault: false });
  const attempt = await scopedDb.towerChallengeAttempt.findFirst({
    where: { id: attemptId, communityId }, select: { userId: true, status: true, proofImages: true, proofMessageId: true },
  });
  if (!attempt) return notFound();
  if (attempt.status === "ASSIGNED" && attempt.userId !== viewerId) return notFound();
  const image = parseTowerProofImages(attempt.proofImages)[index];
  if (!image || image.size > TOWER_PROOF_IMAGE_MAX_BYTES) return notFound();
  const blob = await get(image.path, { access: "private", token }).catch(() => null);
  if (!blob || blob.statusCode !== 200) return notFound();
  return new NextResponse(blob.stream, {
    status: 200,
    headers: {
      "Content-Type": image.mime,
      "Content-Length": String(image.size),
      "Cache-Control": signed ? "public, max-age=86400" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
