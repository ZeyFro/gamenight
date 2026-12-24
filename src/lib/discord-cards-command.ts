import { z } from "zod";
import { count, formatNumber } from "@/components/cartes/album-format";
import type { InteractionOutput } from "@/lib/discord-interactions";
import { withGameNightLink } from "@/lib/discord-links";
import { editSetupResponse } from "@/lib/discord-rest";
import { logger } from "@/lib/logger";
import { plural } from "@/lib/plural";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, RATE_LIMIT_MESSAGE } from "@/lib/rate-limit";
import { isTcgEnabled, isTcgUsagesActive } from "@/lib/tcg/config";
import { readAlbumGames, readBoosterScreen, type AlbumGamesScreen, type BoosterScreen } from "@/lib/tcg/screen-reads";

/**
 * T08 : commande `/cartes`, réponse privée en lecture seule (boosters et album du joueur). N'ouvre, n'achète et n'écrit rien.
 * Interrupteur `DISCORD_CARTES_COMMAND_ENABLED` (exactement `true`, éteint par défaut), en plus de `TCG_ENABLED` ; l'album suit
 * aussi `TCG_USAGES_ENABLED`, comme la page. Mêmes lectures que les écrans : une carte manquante reste un nombre.
 */
const EPHEMERAL = 64;
const REPLY_BUDGET_MS = 10_000;
/** Jeux détaillés dans la réponse ; les autres sont comptés. */
const MAX_GAMES = 10;

const snowflake = z.string().regex(/^[0-9]{16,20}$/);
const commandSchema = z.object({
  type: z.literal(2),
  id: snowflake,
  application_id: snowflake,
  token: z.string().min(1).max(2048),
  guild_id: snowflake.optional(),
  member: z.object({ user: z.object({ id: snowflake }).optional() }).optional(),
  data: z.object({ name: z.literal("cartes") }),
});

export function isCardsCommandEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.DISCORD_CARTES_COMMAND_ENABLED === "true" && isTcgEnabled();
}

const DISABLED_MESSAGE = "Le jeu de cartes n’est pas encore ouvert sur Discord.";
const GUILD_ONLY_MESSAGE = "Utilise cette commande dans le serveur de la communauté.";
const NOT_MEMBER_MESSAGE =
  "Ton compte n’est pas encore membre de cette communauté GameNight. Connecte-toi une première fois sur le site de la communauté, puis réessaie.";
const READ_ERROR_MESSAGE = "Impossible de lire tes cartes pour le moment. Réessaie dans un instant.";

const quiet = (content: string): InteractionOutput => ({
  status: 200,
  body: { type: 4, data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } } },
});

/** Texte de la réponse. `album` : `null` tant que l'album est fermé. */
export function renderCards(boosters: BoosterScreen, album: AlbumGamesScreen | null): string {
  const lines = [
    "🃏 **Tes cartes**",
    "",
    "**Boosters**",
    `• À ouvrir : **${formatNumber(boosters.boosters)}**`,
    `• Booster gratuit du jour : ${boosters.freeBoosterToday === "obtained" ? "déjà reçu ✅" : "à gagner en jouant aujourd’hui"}`,
    `• Achats restants aujourd’hui : ${boosters.purchasesLeftToday} sur ${boosters.dailyPurchaseCap} (${formatNumber(boosters.price)} XP le booster, tu as ${formatNumber(boosters.xpBalance)} XP)`,
  ];
  if (album) {
    const started = album.games.filter((game) => game.completion.owned > 0).sort((a, b) => b.completion.percent - a.completion.percent || a.name.localeCompare(b.name, "fr"));
    const others = album.games.length - Math.min(started.length, MAX_GAMES);
    lines.push("", `**Album** : ${formatNumber(album.overall.owned)} sur ${count(album.overall.total, "carte")} (${album.overall.percent} %)`);
    for (const { name, completion } of started.slice(0, MAX_GAMES)) lines.push(`• ${name} : ${completion.owned} sur ${completion.total} (${completion.percent} %)`);
    if (started.length === 0) lines.push("Ouvre un booster pour commencer ta collection.");
    else if (others > 0) lines.push(`• et ${others} ${plural(others, "autre jeu", "autres jeux")}`);
  }
  return withGameNightLink(lines.join("\n"), "/cartes");
}

/** Serveur actif et adhésion ACTIVE. Même réponse pour un serveur inconnu et un non-membre. */
async function findMember(guildId: string, discordId: string) {
  const membership = await prisma.membership.findFirst({
    where: { status: "ACTIVE", community: { discordGuildId: guildId, status: "ACTIVE" }, user: { discordId } },
    select: { userId: true, communityId: true },
  });
  return membership;
}

async function cardsContent(guildId: string, discordId: string): Promise<string> {
  const member = await findMember(guildId, discordId);
  if (!member) return NOT_MEMBER_MESSAGE;
  const [boosters, album] = await Promise.all([readBoosterScreen(member), isTcgUsagesActive() ? readAlbumGames(member) : null]);
  return renderCards(boosters, album);
}

export function handleSignedCardsCommand(body: unknown, timestamp: string | null): InteractionOutput {
  const parsed = commandSchema.safeParse(body);
  if (!parsed.success) return { status: 400 };
  const { application_id: applicationId, token, guild_id: guildId, member } = parsed.data;
  // La signature seule n'expire pas : un corps signé ancien n'est jamais rejoué.
  if (!timestamp || !(Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300) || applicationId !== process.env.DISCORD_CLIENT_ID) return { status: 400 };
  if (!isCardsCommandEnabled()) return quiet(DISABLED_MESSAGE);
  if (!guildId) return quiet(GUILD_ONLY_MESSAGE);
  const discordId = member?.user?.id;
  if (!discordId) return { status: 400 };
  if (!checkRateLimit(discordId, "discord-cartes", { limit: 10, windowMs: 60_000 })) return quiet(RATE_LIMIT_MESSAGE);

  return {
    status: 200,
    body: { type: 5, data: { flags: EPHEMERAL } },
    runCards: async () => {
      let content: string;
      try {
        content = await cardsContent(guildId, discordId);
      } catch (error) {
        logger.error("discord-cartes", error);
        content = READ_ERROR_MESSAGE;
      }
      const sent = await editSetupResponse({ applicationId, token, content, deadline: new Date(Date.now() + REPLY_BUDGET_MS) });
      if (!sent.ok) logger.error("discord-cartes", "Réponse privée /cartes non livrée.", { kind: sent.kind });
    },
  };
}
