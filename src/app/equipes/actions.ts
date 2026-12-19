"use server";

import { redirect } from "next/navigation";
import { TeamRecruitmentMode } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/current-user";
import { checkRateLimit } from "@/lib/rate-limit";
import { teamCooldownEndFor } from "@/lib/community-teams";
import { prisma } from "@/lib/prisma";
import { TEAM_REJOIN_WAIT_MS } from "@/lib/team-cooldown";
import { getCommunityTeamsCommunityId, joinCommunityTeam, leaveCommunityTeam, setCommunityTeamRecruitment, setCommunityTeamRecruitmentMode, setCommunityTeamIdentity, transferCommunityTeamCaptain, dissolveCommunityTeam } from "@/lib/community-teams";
import { parseTeamIdentity } from "@/lib/team-identity";
import { idSchema } from "@/lib/validations";
import { answerTeamInvitation } from "@/lib/community-team-invitations";
import { createTeamByNameFromSite, inviteMemberFromSite, setTitleFromSite } from "@/lib/community-team-site";
import { getTeamRecruitmentCriteriaCommunityId, saveTeamRecruitmentCriteria } from "@/lib/team-recruitment-criteria";
import { parseTeamRecruitmentCriteriaForm } from "@/lib/team-recruitment-criteria-rules";
import {
  listTeamMemberDiscordIds,
  requestTeamSpaceAfterDissolution,
  requestTeamSpaceMemberSync,
  requestTeamSpaceProvisionForCreator,
} from "@/lib/discord-team-space-hooks";

/** `until` : fin du délai d'équipe (refus pour délai) ou fin du délai qui commence (départ), affichée en français par la page. */
function done(result: string, until?: Date | null): never {
  revalidatePath("/equipes");
  redirect(`/equipes?result=${result}${until ? `&until=${until.getTime()}` : ""}`);
}

async function authorizedUser(action: string) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const communityId = await getCommunityTeamsCommunityId(user.id);
  if (!communityId) redirect("/equipes?result=unavailable");
  if (!checkRateLimit(user.id, action)) done("rate");
  return { user, communityId };
}

/** Création par le NOM seul (comme `/equipe creer`) : le nom est validé par `parseTeamName`, rien d'autre n'est lu dans le formulaire. */
export async function createCommunityTeamAction(formData: FormData): Promise<void> {
  const { user, communityId } = await authorizedUser("createCommunityTeam");
  const name = formData.get("name");
  if (typeof name !== "string") done("invalid");
  const rawMode = formData.get("recruitmentMode");
  const recruitmentMode = Object.values(TeamRecruitmentMode).includes(rawMode as TeamRecruitmentMode)
    ? rawMode as TeamRecruitmentMode : TeamRecruitmentMode.OPEN;
  const result = await createTeamByNameFromSite(user.id, communityId, name, recruitmentMode);
  // Option A : une équipe créée demande tout de suite son salon privé (UN salon texte). No-op sans `DISCORD_TEAM_SPACES_ENABLED`.
  if (result === "created") await requestTeamSpaceProvisionForCreator({ communityId, userId: user.id });
  done(result, result === "cooldown" ? await teamCooldownEndFor(prisma, user.id, communityId) : null);
}

/** N'importe quel membre de l'équipe invite (même chemin que `/equipe inviter`) : l'inviteur est la session, jamais un champ du formulaire. */
export async function inviteToTeamAction(formData: FormData): Promise<void> {
  const { user, communityId } = await authorizedUser("inviteToTeam");
  const inviteeId = idSchema.safeParse(formData.get("inviteeId"));
  if (!inviteeId.success) done("invalid");
  const result = await inviteMemberFromSite(user.id, communityId, inviteeId.data);
  done(`invite_${result.status}`, result.status === "cooldown" ? result.cooldownEnd : null);
}

/** Réponse à une invitation reçue : seule l'invitation ADRESSÉE à la session est retrouvée (sinon « introuvable »). */
export async function answerTeamInvitationAction(formData: FormData): Promise<void> {
  const { user, communityId } = await authorizedUser("answerTeamInvitation");
  const invitationId = idSchema.safeParse(formData.get("invitationId"));
  const decision = formData.get("decision");
  if (!invitationId.success || (decision !== "accept" && decision !== "decline")) done("invalid");
  const answer = await answerTeamInvitation({ invitationId: invitationId.data, discordId: user.discordId, action: decision });
  if (answer.status === "accepted" && answer.teamId) {
    await requestTeamSpaceMemberSync({ communityId: answer.communityId ?? communityId, teamId: answer.teamId, discordId: user.discordId });
  }
  done(`answer_${answer.status}`, answer.status === "cooldown" ? answer.cooldownEnd : null);
}

/** Titre honorifique : réservé au créateur, revérifié par le service (`setTeamMemberTitle`). Aucun droit n'en découle. */
export async function setTeamMemberTitleAction(formData: FormData): Promise<void> {
  const { user, communityId } = await authorizedUser("setTeamMemberTitle");
  const targetId = idSchema.safeParse(formData.get("memberId"));
  const title = formData.get("title");
  if (!targetId.success || typeof title !== "string") done("invalid");
  done(`title_${await setTitleFromSite(user.id, communityId, targetId.data, title)}`);
}

export async function joinCommunityTeamAction(formData: FormData): Promise<void> {
  const { user, communityId } = await authorizedUser("joinCommunityTeam");
  const teamId = idSchema.safeParse(formData.get("teamId"));
  if (!teamId.success) done("invalid");
  const result = await joinCommunityTeam(user.id, communityId, teamId.data);
  if (result === "joined") await requestTeamSpaceMemberSync({ communityId, teamId: teamId.data, discordId: user.discordId });
  done(result, result === "cooldown" ? await teamCooldownEndFor(prisma, user.id, communityId) : null);
}

export async function leaveCommunityTeamAction(formData: FormData): Promise<void> {
  const { user, communityId } = await authorizedUser("leaveCommunityTeam");
  const teamId = idSchema.safeParse(formData.get("teamId"));
  if (!teamId.success) done("invalid");
  // Lu AVANT le départ : après la dissolution, la liste des anciens membres est vide.
  const formerMemberDiscordIds = await listTeamMemberDiscordIds(communityId, teamId.data);
  const result = await leaveCommunityTeam(user.id, communityId, teamId.data, {
    confirmDissolution: formData.get("confirm") === "dissolution",
  });
  if (result === "left") await requestTeamSpaceMemberSync({ communityId, teamId: teamId.data, discordId: user.discordId });
  if (result === "dissolved_last_member") {
    await requestTeamSpaceAfterDissolution({ communityId, teamId: teamId.data, actorUserId: user.id, formerMemberDiscordIds });
  }
  done(result, result === "left" || result === "dissolved_last_member" ? new Date(Date.now() + TEAM_REJOIN_WAIT_MS) : null);
}

export async function setCommunityTeamRecruitmentAction(formData: FormData): Promise<void> {
  const { user, communityId } = await authorizedUser("setCommunityTeamRecruitment");
  const teamId = idSchema.safeParse(formData.get("teamId"));
  const open = formData.get("open");
  if (!teamId.success || (open !== "true" && open !== "false")) done("invalid");
  done(await setCommunityTeamRecruitment(user.id, communityId, teamId.data, open === "true"));
}

export async function setCommunityTeamRecruitmentModeAction(formData: FormData): Promise<void> {
  const { user, communityId } = await authorizedUser("setCommunityTeamRecruitmentMode");
  const teamId = idSchema.safeParse(formData.get("teamId"));
  const mode = formData.get("recruitmentMode");
  if (!teamId.success || typeof mode !== "string" || !Object.values(TeamRecruitmentMode).includes(mode as TeamRecruitmentMode)) done("invalid");
  done(`recruitment_${await setCommunityTeamRecruitmentMode(user.id, communityId, teamId.data, mode as TeamRecruitmentMode)}`);
}

function doneManagement(result: string): never {
  revalidatePath("/equipes");
  revalidatePath("/equipes/gestion");
  redirect(`/equipes/gestion?result=${result}`);
}

export async function setCommunityTeamIdentityAction(formData: FormData): Promise<void> {
  const { user, communityId } = await authorizedUser("setCommunityTeamIdentity");
  const teamId = idSchema.safeParse(formData.get("teamId"));
  const color = formData.get("noColor") === "on" ? "" : formData.get("color");
  const identity = parseTeamIdentity(color, formData.get("emblem"));
  if (!teamId.success || !identity) doneManagement("invalid");
  const result = await setCommunityTeamIdentity(user.id, communityId, teamId.data, identity);
  doneManagement(result === "saved" ? "identity_saved" : result);
}

export async function transferCommunityTeamCaptainAction(formData: FormData): Promise<void> {
  const { user, communityId } = await authorizedUser("transferCommunityTeamCaptain");
  const teamId = idSchema.safeParse(formData.get("teamId"));
  const successorId = idSchema.safeParse(formData.get("successorId"));
  if (!teamId.success || !successorId.success) done("invalid");
  doneManagement(await transferCommunityTeamCaptain(user.id, communityId, teamId.data, successorId.data));
}

export async function saveTeamRecruitmentCriteriaAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const communityId = await getTeamRecruitmentCriteriaCommunityId(user.id);
  if (!communityId) doneManagement("unavailable");
  if (!checkRateLimit(user.id, "saveTeamRecruitmentCriteria")) doneManagement("rate");
  const input = parseTeamRecruitmentCriteriaForm(formData);
  if (!input.success) doneManagement("invalid");
  doneManagement(await saveTeamRecruitmentCriteria(user.id, communityId, input.data));
}

/** Dissolution : réservée au CRÉATEUR de l'équipe (`authority: "creator"`, comme `/equipe dissoudre`), avec confirmation explicite. */
export async function dissolveCommunityTeamAction(formData: FormData): Promise<void> {
  const { user, communityId } = await authorizedUser("dissolveCommunityTeam");
  const fromTeamsPage = formData.get("from") === "equipes";
  const teamId = idSchema.safeParse(formData.get("teamId"));
  if (!teamId.success || formData.get("confirm") !== "DISSOLVE") return fromTeamsPage ? done("invalid") : doneManagement("invalid");
  const formerMemberDiscordIds = await listTeamMemberDiscordIds(communityId, teamId.data);
  const result = await dissolveCommunityTeam(user.id, communityId, teamId.data, { authority: "creator" });
  if (result === "dissolved") await requestTeamSpaceAfterDissolution({ communityId, teamId: teamId.data, actorUserId: user.id, formerMemberDiscordIds });
  if (!fromTeamsPage) return doneManagement(result);
  return done(result === "dissolved" ? "dissolve_dissolved" : result === "invalid" ? "dissolve_not_creator" : result, result === "dissolved" ? new Date(Date.now() + TEAM_REJOIN_WAIT_MS) : null);
}
