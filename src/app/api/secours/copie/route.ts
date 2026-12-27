import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { isReadOnlyMode } from "@/lib/read-only";

export const dynamic = "force-dynamic";

/**
 * Date de la dernière copie de la base du serveur maison dans CETTE base (deploy/secours-miroir.sh), lue par la
 * bascule avant de montrer le secours (#1151). N'existe que sur le site en pause ; ne rend rien d'autre qu'une date.
 */
export async function GET() {
  if (!isReadOnlyMode()) return new NextResponse(null, { status: 404 });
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
