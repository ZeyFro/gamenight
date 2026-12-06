"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/current-user";
import { checkRateLimit } from "@/lib/rate-limit";
import { joinTeamByInviteToken } from "@/lib/team-invite-link-flow";
import { verifyTeamInviteToken, teamInviteLinkPath } from "@/lib/team-invite-link";
import { requestTeamSpaceMemberSync } from "@/lib/discord-team-space-hooks";

/**
 * « Rejoindre l'équipe X » depuis le lien d'invitation. Le jeton vient du champ caché et est REVÉRIFIÉ par le service (signature et
 * fenêtre) : aucun identifiant d'équipe ni de communauté n'est lu dans le formulaire. Mêmes règles que `/equipe rejoindre`.
 */
export async function joinTeamByLinkAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const token = formData.get("token");
  if (typeof token !== "string") redirect("/equipes?result=link_invalid");
  if (!checkRateLimit(user.id, "joinTeamByLink")) redirect("/equipes?result=rate");
  const result = await joinTeamByInviteToken(user.id, token);
  if (result.status === "invalid") redirect("/equipes?result=link_invalid");
  if (result.status === "rate") redirect("/equipes?result=link_rate");
  if (result.status === "joined") {
    await requestTeamSpaceMemberSync({ communityId: result.communityId, teamId: result.teamId, discordId: user.discordId });
    revalidatePath("/equipes");
    redirect("/equipes?result=joined");
  }
  // Le jeton vient d'être accepté par `verifyTeamInviteToken` : sa forme est sûre à remettre dans l'adresse.
  if (!verifyTeamInviteToken(token)) redirect("/equipes?result=link_invalid");
  const until = result.status === "cooldown" && result.cooldownEnd ? `&until=${result.cooldownEnd.getTime()}` : "";
  redirect(`${teamInviteLinkPath(token)}?result=${result.status}${until}`);
}
