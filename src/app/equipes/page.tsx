import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/current-user";
import { getCommunityTeamsCommunityId, listCommunityTeams } from "@/lib/community-teams";
import { createCommunityTeamAction, joinCommunityTeamAction, leaveCommunityTeamAction, setCommunityTeamRecruitmentModeAction } from "./actions";
import { ReceivedInvitations, TeamDissolveForm, TeamInviteForm, TeamMembersList } from "./TeamSitePanels";
import { listReceivedTeamInvitations, listTeamInviteCandidates } from "@/lib/community-team-site";
import { TEAM_SITE_RESULTS } from "@/lib/community-team-site-rules";
import { TEAM_NAME_MAX, TEAM_NAME_MIN, teamCapacity } from "@/lib/community-team-command-rules";
import { TeamBadge } from "./TeamBadge";
import { CopyInviteLink } from "./CopyInviteLink";
import { createTeamInviteToken, teamInviteLinkUrl } from "@/lib/team-invite-link";
import { cooldownResultMessage, parseCooldownParam, teamCooldownMessage, TEAM_REJOIN_WAIT_MS } from "@/lib/team-cooldown";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { pageMetadata } from "@/lib/page-title";
import { teamGameLabel } from "@/lib/community-teams-rules";
import { isTeamApplicationsEnabled } from "@/lib/team-applications-rules";
import { teamRivalriesEnabled } from "@/lib/team-rivalries-rules";
import { loadTeamSpaceCaptainAlerts } from "@/lib/team-space-captain-alert";
import { listTeamRecruitmentCriteria } from "@/lib/team-recruitment-criteria";
import { TeamCriteriaSummary } from "./TeamCriteria";
import { loadTeamSpaceNotices } from "@/lib/team-space-notice";
import { TeamRecruitmentMode } from "@prisma/client";
import { isFactionWarEnabled } from "@/lib/faction-war/config";
import { isV6Enabled } from "@/lib/v6";
import { ConfirmSubmitButton } from "@/components/projets/ConfirmSubmitButton";
import { teamInviteDeliveryAvailable } from "@/lib/team-invitation-notify";

export const metadata = pageMetadata("Familles et aventures");

/** #1237 : la règle des 7 jours est dite AVANT le départ, pas seulement après. */
const LEAVE_CONFIRM = `Quitter la famille ? Tu ne pourras rejoindre ou créer une autre famille que dans ${TEAM_REJOIN_WAIT_MS / 86_400_000} jours.`;

const RESULTS: Record<string, string> = {
  created: "Ta famille est créée.", joined: "Tu as rejoint la famille.", already: "Tu fais déjà partie de cette famille.",
  left: "Tu as quitté la famille.", dissolved_last_member: "Tu étais le dernier membre : la famille est dissoute et ses salons seront supprimés.", confirm_dissolution: "Tu es le dernier membre : coche « Confirmer la dissolution » pour quitter et dissoudre la famille.", active_challenges: "Impossible pour l’instant : un défi de cette famille est encore en cours.", open_report_or_appeal: "Impossible de dissoudre : un signalement ou une contestation de cette famille est encore ouvert.", leader: "Tu es seul dans la famille : tu ne peux la quitter qu’avec un successeur, ou en la dissolvant.",
  duplicate_name: "Une famille de cette communauté porte déjà ce nom.", closed: "Le recrutement est fermé.", application_required: "Cette famille recrute sur candidature : utilise l’onglet Candidatures.", full: "Cette famille est complète.", missing: "Famille introuvable.",
  limit: "Limite atteinte : trois familles créées par période de 24 heures.",
  already_team: "Tu es déjà membre d’une famille de cette communauté.",
  cooldown: teamCooldownMessage("self", null), invalid: "Vérifie les informations saisies.",
  rate: "Trop de demandes, réessaie dans une minute.",
  unavailable: "Les familles ne sont pas activées ou tu n’es pas membre actif de cette communauté.",
  recruitment_saved: "Mode de recrutement mis à jour.", recruitment_missing: "Seul le responsable actif peut modifier le recrutement.", recruitment_full: "Libère une place avant d’ouvrir ce recrutement.", recruitment_unavailable: "Les familles ne sont pas disponibles.",
  ...TEAM_SITE_RESULTS,
};

export default async function CommunityTeamsPage({ searchParams }: { searchParams: Promise<{ result?: string; until?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const communityId = await getCommunityTeamsCommunityId(user.id);
  if (!communityId) {
    return <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-8"><h1 className="text-2xl font-semibold">🧭 Familles et aventures</h1><Card className="text-sm text-muted">Les familles ne sont pas activées dans ta communauté.</Card><Link className="text-sm text-accent" href="/jouer-maintenant">Trouver une partie spontanée →</Link></div>;
  }
  // Même condition que l'envoi : sans elle, aucun message privé ne part (invitation comme candidature).
  const dmAvailable = teamInviteDeliveryAvailable();
  const [{ result, until }, teams, invitations] = await Promise.all([
    searchParams,
    listCommunityTeams(user.id, communityId),
    listReceivedTeamInvitations(user.id, communityId),
  ]);
  const myTeam = teams.find((team) => team.members.some((member) => member.userId === user.id)) ?? null;
  const inviteCandidates = myTeam ? await listTeamInviteCandidates(user.id, communityId) : [];
  const criteriaByTeam = await listTeamRecruitmentCriteria(user.id, communityId, teams.map((team) => team.id));
  const spaceNotices = await loadTeamSpaceNotices(user.id, communityId, teams.filter((team) => team.members.some((member) => member.userId === user.id)).map((team) => team.id));
  const hasCaptainedTeam = teams.some((team) => (team.captainId ?? team.createdById) === user.id);
  const spaceAlerts = await loadTeamSpaceCaptainAlerts(user.id, communityId, teams.filter((team) => (team.captainId ?? team.createdById) === user.id).map((team) => team.id));

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <header>
        <h1 className="text-2xl font-semibold text-foreground">🧭 Familles et aventures</h1>
        <p className="mt-2 text-sm text-muted">Monte un projet durable, recrute des compagnons et joue à ton rythme. {dmAvailable ? "Aucun ping : seules les personnes concernées reçoivent un message privé Discord." : "Aucun ping ni message Discord n’est envoyé."}</p>
        {isTeamApplicationsEnabled() && <p className="mt-2 text-sm"><Link href="/equipes/candidatures" className="text-accent underline-offset-4 hover:underline">Candidatures de famille →</Link></p>}
        {isFactionWarEnabled() && isV6Enabled() && <p className="mt-2 text-sm"><Link href="/factions" className="text-accent underline-offset-4 hover:underline">Guerre des factions →</Link></p>}
      </header>
      {hasCaptainedTeam && <Link href="/equipes/gestion" className="text-sm font-medium text-accent hover:underline">
        Gérer mes familles →
      </Link>}
      {result && RESULTS[result] && <p role="status" className="rounded-lg bg-accent/10 p-3 text-sm text-foreground">{cooldownResultMessage(result, RESULTS[result], parseCooldownParam(until))}</p>}

      <ReceivedInvitations invitations={invitations} />

      {!myTeam && <Card>
        <h2 className="mb-3 font-semibold text-foreground">Créer ma famille</h2>
        <form action={createCommunityTeamAction} className="grid min-w-0 grid-cols-1 gap-3">
          <label className="grid min-w-0 gap-1 text-sm text-foreground">Nom de la famille<input name="name" required minLength={TEAM_NAME_MIN} maxLength={TEAM_NAME_MAX} placeholder="Les Veilleurs" className="min-w-0 rounded-lg border border-border bg-background px-3 py-3 text-base" /></label>
          <label className="grid min-w-0 gap-1 text-sm text-foreground">Mode de recrutement
            <select name="recruitmentMode" defaultValue={TeamRecruitmentMode.OPEN} className="min-w-0 rounded-lg border border-border bg-background px-3 py-3 text-base">
              <option value={TeamRecruitmentMode.OPEN}>Ouvert — rejoindre directement</option>
              <option value={TeamRecruitmentMode.APPLICATION}>Candidature — validation du capitaine</option>
              <option value={TeamRecruitmentMode.INVITE_ONLY}>Sur invitation — lien ou invitation nominative</option>
            </select>
          </label>
          <p className="text-xs text-muted">{TEAM_NAME_MIN} à {TEAM_NAME_MAX} caractères. Tu en es le créateur et tu invites ensuite qui tu veux ; son salon privé sur Discord est préparé automatiquement.</p>
          <Button type="submit" variant="primary">Créer la famille</Button>
        </form>
      </Card>}

      <section className="grid grid-cols-1 gap-3" aria-labelledby="teams-title">
        <h2 id="teams-title" className="font-semibold text-foreground">Aventures de la communauté ({teams.length})</h2>
        {teams.length === 0 ? <EmptyState icon="🧭" title="Aucune aventure en cours." /> : teams.map((team) => {
          const isMember = team.members.some((member) => member.userId === user.id);
          const leaderId = team.captainId ?? (team.createdBy.memberships.length ? team.createdById : team.members[0]?.userId);
          const leaderName = team.captain?.discordName ?? (team.createdBy.memberships.length ? team.createdBy.discordName : team.members[0]?.user.discordName ?? "aucun membre actif");
          const isLeader = leaderId === user.id;
          return <Card key={team.id} className="grid min-w-0 grid-cols-1 gap-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 break-words"><p className="font-semibold text-foreground"><TeamBadge color={team.color} emblem={team.emblem} />{team.name}</p><p className="text-sm text-muted">{teamGameLabel(team)} · {team.platform} · {team._count.members}/{teamCapacity(team.maxMembers)} joueurs</p></div>
              <span className="text-xs text-muted">{{ OPEN: "Recrutement ouvert", APPLICATION: "Sur candidature", INVITE_ONLY: "Sur invitation", CLOSED: "Recrutement fermé" }[team.recruitmentMode]}</span>
            </div>
            <p className="whitespace-pre-wrap text-sm text-foreground">{team.description}</p>
            <TeamCriteriaSummary criteria={criteriaByTeam.get(team.id)} />
            {isLeader && spaceAlerts.get(team.id) && <p role="status" className="rounded-lg bg-accent/10 p-3 text-sm text-foreground">{spaceAlerts.get(team.id)!.message}</p>}
            <p className="text-xs text-muted">Responsable : {leaderName}</p>
            <TeamMembersList teamId={team.id} leaderId={leaderId ?? null} viewerIsCreator={isMember && team.createdById === user.id}
              members={team.members.map((member) => ({ userId: member.userId, discordName: member.user.discordName, title: member.title }))} />
            {teamRivalriesEnabled() && <Link href={`/equipes/${team.id}/rivalites`} className="text-sm text-accent underline-offset-4 hover:underline">⚔️ Rivalités et historique</Link>}
            {isMember && spaceNotices.get(team.id) && <div className="grid min-w-0 gap-1 rounded-lg bg-accent/10 p-3 text-sm text-foreground">
              <p>Ta famille a un salon privé sur Discord.</p>
              <a href={spaceNotices.get(team.id)!.textUrl} target="_blank" rel="noopener noreferrer" className="break-words text-accent underline-offset-4 hover:underline">Ouvrir le salon →</a>
            </div>}
            {isMember && <TeamInviteForm candidates={inviteCandidates} dmAvailable={dmAvailable} />}
            {isLeader && (() => {
              const token = team.isRecruiting && team.recruitmentMode !== TeamRecruitmentMode.APPLICATION ? createTeamInviteToken(team.id) : null;
              return <div className="grid min-w-0 gap-2 border-t border-border pt-3">
                <p className="text-sm font-medium text-foreground">Lien d’invitation de la famille</p>
                {token ? <CopyInviteLink url={teamInviteLinkUrl(token)} /> : <p className="text-xs text-muted">{team.isRecruiting ? "Le lien d’invitation n’est pas disponible pour le moment." : "Rouvre le recrutement pour réactiver le lien d’invitation."}</p>}
                <p className="text-xs text-muted">Un seul lien pour tout le groupe : chacun se connecte puis clique sur « Rejoindre la famille ». Mêmes règles que la commande /famille rejoindre (membre actif, place libre, une famille par joueur). Fermer le recrutement désactive le lien ; il expire seul après 30 à 60 jours.</p>
              </div>;
            })()}
            {isMember && <div className="grid gap-2 border-t border-border pt-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-foreground">Score de la famille</p>
                <p className="text-sm font-semibold text-accent">{team.xpScore.totalXp.toLocaleString("fr-FR")} XP</p>
              </div>
              <p className="text-xs text-muted">Somme de l’XP GameNight des membres actuels dans cette communauté.</p>
              <ol className="grid grid-cols-1 gap-1">
                {team.xpScore.members.map((member, index) => <li key={member.userId} className="flex min-w-0 justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-foreground">{index + 1}. {member.discordName}</span>
                  <span className="whitespace-nowrap text-muted">{member.xpTotal.toLocaleString("fr-FR")} XP</span>
                </li>)}
              </ol>
            </div>}
            {team.sessions.length > 0 && <div className="grid gap-1 border-t border-border pt-3">
              <p className="text-xs font-medium text-muted">Séances GameNight accessibles</p>
              {team.sessions.map((session) => <Link key={session.id} href={`/sessions/${session.id}`} className="text-sm text-accent hover:underline">
                {new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(session.date)} · {session.decidedGame?.name ?? "Vote en cours"}
              </Link>)}
            </div>}
            {isMember && team.createdById === user.id && <TeamDissolveForm teamId={team.id} />}
            {isLeader ? <div className="flex flex-wrap gap-2"><form action={setCommunityTeamRecruitmentModeAction} className="flex flex-wrap gap-2">
              <input type="hidden" name="teamId" value={team.id} />
              <label className="sr-only" htmlFor={`recruitment-${team.id}`}>Mode de recrutement</label>
              <select id={`recruitment-${team.id}`} name="recruitmentMode" defaultValue={team.recruitmentMode} className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground">
                <option value="OPEN">Ouvert</option><option value="APPLICATION">Sur candidature</option><option value="INVITE_ONLY">Sur invitation</option><option value="CLOSED">Fermé</option>
              </select>
              <Button type="submit" size="sm">Enregistrer</Button>
            </form><form action={leaveCommunityTeamAction} className="flex flex-col gap-2">
              <input type="hidden" name="teamId" value={team.id} />
              <label className="flex items-center gap-2 text-xs text-muted">
                <input type="checkbox" name="confirm" value="dissolution" />
                Confirmer la dissolution si je suis le dernier membre
              </label>
              <ConfirmSubmitButton variant="secondary" message={LEAVE_CONFIRM}>Quitter la famille</ConfirmSubmitButton>
            </form></div> : isMember ? <form action={leaveCommunityTeamAction} className="flex flex-col gap-2">
              <input type="hidden" name="teamId" value={team.id} />
              {/* D5 : le dernier membre ACTIF (capitaine ou non) doit pouvoir confirmer la dissolution,
                  sinon un membre seul dans une équipe dont le capitaine est inactif ne peut jamais partir. */}
              <label className="flex items-center gap-2 text-xs text-muted">
                <input type="checkbox" name="confirm" value="dissolution" />
                Confirmer la dissolution si je suis le dernier membre
              </label>
              <ConfirmSubmitButton variant="secondary" message={LEAVE_CONFIRM}>Quitter la famille</ConfirmSubmitButton>
            </form> : team.isRecruiting && team.recruitmentMode === TeamRecruitmentMode.APPLICATION && team._count.members < team.maxMembers && isTeamApplicationsEnabled() ? <Link className="text-sm text-accent underline-offset-4 hover:underline" href="/equipes/candidatures">Candidater auprès du capitaine →</Link> : team.isRecruiting && team.recruitmentMode === TeamRecruitmentMode.OPEN && team._count.members < team.maxMembers ? <form action={joinCommunityTeamAction}>
              <input type="hidden" name="teamId" value={team.id} /><Button type="submit" size="sm" variant="primary">Rejoindre la famille</Button>
            </form> : null}
          </Card>;
        })}
      </section>
    </div>
  );
}
