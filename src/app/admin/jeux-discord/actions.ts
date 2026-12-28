"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin";
import { recordSensitiveOperation } from "@/lib/sensitive-operation-log";
import { isDiscordPlayEnabled, gameNameKey } from "@/lib/discord-play-rules";
import { forgetGameName } from "@/lib/discord-play";

/**
 * R12 : décision d'un admin sur un nom de jeu inconnu. Le relier à un jeu du catalogue (l'XP compte à partir de maintenant, rien
 * de rétroactif) ou l'écarter (plus jamais suivi). `jeu` vide = écarter.
 */
export async function decideDiscordGame(formData: FormData) {
  const user = await requireAdmin();
  if (!user) redirect("/");
  if (!isDiscordPlayEnabled()) return;
  const nameKey = String(formData.get("nameKey") ?? "");
  const gameName = String(formData.get("jeu") ?? "").trim();
  const ignore = formData.get("decision") === "ecarter";

  let gameId: string | null = null;
  if (!ignore) {
    const wanted = gameNameKey(gameName);
    const matches = wanted ? (await prisma.game.findMany({ select: { id: true, name: true } })).filter(g => gameNameKey(g.name) === wanted) : [];
    if (matches.length !== 1) redirect("/admin/jeux-discord?erreur=jeu");
    gameId = matches[0].id;
  }
  const entry = await prisma.discordGameName.findUnique({ where: { nameKey }, select: { name: true } });
  const { count } = await prisma.discordGameName.updateMany({ where: { nameKey }, data: { status: ignore ? "IGNORED" : "APPROVED", gameId } });
  if (ignore && entry) await forgetGameName(entry.name);
  await recordSensitiveOperation({ actorId: user.id, action: "admin.discord_games", target: gameId, outcome: count === 0 ? "not_found" : ignore ? "ignored" : "approved" });
  revalidatePath("/admin/jeux-discord");
}
