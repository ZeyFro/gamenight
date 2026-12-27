import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { isReadOnlyMode } from "@/lib/read-only";
import { checkCronAuth } from "@/lib/cron-auth";
import { isVercelPreview } from "@/lib/preview-safety";

export const dynamic = "force-dynamic";

/**
 * Date de la dernière copie de la base du serveur maison dans CETTE base (deploy/secours-miroir.sh), lue par la
 * bascule avant de montrer le secours (#1151). N'existe que sur le site en pause ; ne rend rien d'autre qu'une date.
 * Secret de la sonde de santé (`HEALTH_CHECK_SECRET`) : sans lui, n'importe qui réveillerait la base.
 */
export async function GET(request: Request) {
  if (!isReadOnlyMode()) return new NextResponse(null, { status: 404 });
  const blocked = isVercelPreview({ ...process.env, READ_ONLY_MODE: undefined });
  const auth = checkCronAuth(process.env.HEALTH_CHECK_SECRET, request.headers.get("authorization"), blocked);
  if (!auth.ok) return new NextResponse(null, { status: auth.status });
  let copie: Date | null = null;
  try {
    const rows = await prisma.$queryRaw<{ faite_le: Date }[]>`SELECT faite_le FROM gn_secours.copie`;
    copie = rows[0]?.faite_le ?? null;
  } catch (error) {
    // Table absente tant qu'aucune copie n'a été faite : la bascule reste en pause.
    logger.error("secours-copie", error);
  }
  return NextResponse.json({ copie }, { headers: { "Cache-Control": "no-store" } });
}
