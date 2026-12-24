import { NextResponse } from "next/server";
import { bannerVersion, isBannerAnimationLevelEnabled, verifyDiscordBannerLink } from "@/lib/banner-animation";
import { BannerSourceError, loadStillBanner } from "@/lib/banner-source";
import { BannerStillError, type StillBanner } from "@/lib/banner-still";
import { canViewPote } from "@/lib/community-isolation";
import { getCurrentUser } from "@/lib/current-user";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { profileVisibilityWhere } from "@/lib/profile-visibility";
import { checkRateLimit } from "@/lib/rate-limit";
import { isV6Enabled } from "@/lib/v6";

const ID = /^[a-zA-Z0-9_-]{1,191}$/;
const CHUNK_BYTES = 64 * 1024;
// La page Potes affiche une bannière par membre, sans pagination.
const VIEWER_LIMIT = { limit: 300, windowMs: 60_000 };
const DISCORD_LIMIT = { limit: 60, windowMs: 60_000 };

const empty = (status: number) => new NextResponse(null, { status, headers: { "Cache-Control": "private, no-store" } });

/**
 * Image FIXE de la bannière d'un profil (docs/PROFIL_PERSONNALISATION.md). Ne reçoit qu'un identifiant de profil, jamais une
 * adresse : la bannière est lue en base. L'accès est revérifié à CHAQUE requête, avant le 304, le cache et l'hébergeur ; un profil
 * masqué, inconnu, d'un autre serveur ou d'un non-ami donne le même 404. Deux accès : la session, ou le lien signé de Discord (`?s=`).
 */
export async function GET(request: Request, { params }: { params: Promise<{ userId: string }> }) {
  // Règle de niveau éteinte : seule la V6 s'en sert, pour figer la bannière du membre connecté (« réduire les animations »).
  const levelRule = isBannerAnimationLevelEnabled();
  if (!levelRule && !isV6Enabled()) return empty(404);
  const { userId } = await params;
  if (!ID.test(userId)) return empty(404);

  const query = new URL(request.url).searchParams;
  let bannerUrl: string | null | undefined;
  let signedVersion: string | null = null;
  if (query.has("s")) {
    if (!levelRule) return empty(404);
    const link = verifyDiscordBannerLink(userId, query);
    if (!link) return empty(404);
    if (!checkRateLimit(userId, "profileBannerDiscord", DISCORD_LIMIT)) return empty(429);
    signedVersion = link.version;
    const member = { some: { communityId: link.communityId, status: "ACTIVE" as const, community: { status: "ACTIVE" as const } } };
    bannerUrl = (await prisma.user.findFirst({ where: { id: userId, memberships: member, ...profileVisibilityWhere() }, select: { bannerUrl: true } }))?.bannerUrl;
  } else {
    const viewer = await getCurrentUser({ recordActivity: false });
    if (!viewer || (!levelRule && viewer.id !== userId)) return empty(404);
    if (!checkRateLimit(viewer.id, "profileBanner", VIEWER_LIMIT)) return empty(429);
    if (!(await canViewPote(viewer.id, userId))) return empty(404);
    bannerUrl = (await prisma.user.findUnique({ where: { id: userId }, select: { bannerUrl: true } }))?.bannerUrl;
  }

  const version = bannerUrl ? bannerVersion(userId, bannerUrl) : null;
  if (!bannerUrl || !version || (signedVersion !== null && signedVersion !== version)) return empty(404);

  // Ni CDN partagé ni durée de vie : le navigateur redemande à chaque affichage, et le contrôle ci-dessus s'applique avant le 304.
  const headers = { "Cache-Control": "private, no-cache", ETag: `"${version}"`, "X-Content-Type-Options": "nosniff" };
  const known = (request.headers.get("if-none-match") ?? "").split(",").map((tag) => tag.trim().replace(/^W\//, ""));
  if (known.includes(headers.ETag)) return new NextResponse(null, { status: 304, headers });

  let still: StillBanner;
  try {
    still = await loadStillBanner(bannerUrl);
  } catch (error) {
    if (!(error instanceof BannerSourceError || error instanceof BannerStillError)) throw error;
    // Code court seulement : ni adresse, ni profil. `BannerImage` retombe sur son dégradé.
    logger.warn("profile-banner", "Image fixe de bannière indisponible.", { code: error.code });
    return empty(502);
  }
  return new NextResponse(streamOf(still.bytes), { status: 200, headers: { ...headers, "Content-Type": still.mime, "Content-Disposition": "inline" } });
}

/** Réponse en flux, sans `Content-Length` : une réponse d'un bloc est limitée à 4,5 Mo sur Vercel, une bannière à 5 Mo. */
function streamOf(bytes: Uint8Array): ReadableStream<Uint8Array> {
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= bytes.byteLength) return controller.close();
      controller.enqueue(bytes.slice(offset, offset + CHUNK_BYTES)); // copie : le tampon du cache n'est jamais cédé
      offset += CHUNK_BYTES;
    },
  });
}
