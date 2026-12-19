import { teamGameLabel } from "@/lib/community-teams-rules";
import { teamCapacity } from "@/lib/community-team-command-rules";
import { redirect } from "next/navigation";
import { TeamRecruitmentMode } from "@prisma/client";
import Link from "next/link";
import { getCurrentUser } from "@/lib/current-user";
import { listCommunityTeams } from "@/lib/community-teams";
import { getTeamApplicationsCommunityId, listMyTeamApplications, listPendingApplicationsForLeader } from "@/lib/team-applications";
import { TEAM_APPLICATION_MESSAGE_MAX } from "@/lib/team-applications-rules";
import { isTeamRecruitersEnabled } from "@/lib/team-recruiters-rules";
import { listMyGuestInvitations } from "@/lib/team-recruiters";
import { respondTeamGuestAction } from "../recruteurs/actions";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { pageMetadata } from "@/lib/page-title";
import { listTeamRecruitmentCriteria } from "@/lib/team-recruitment-criteria";
import { TeamCriteriaSummary } from "../TeamCriteria";
import { cooldownResultMessage, parseCooldownParam, teamCooldownMessage } from "@/lib/team-cooldown";
import { applyToTeamAction, decideTeamApplicationAction, withdrawTeamApplicationAction } from "./actions";

export const metadata = pageMetadata("Candidatures de famille");

const RESULTS: Record<string, string> = {
  applied: "Ta candidature est envoyée au responsable.", accepted: "Candidature acceptée : le joueur a rejoint la famille.",
  declined: "Candidature refusée.", withdrawn: "Candidature retirée.", already_member: "Tu fais déjà partie de cette famille.",
  already_team: "Ce joueur fait déjà partie d’une autre famille : une seule famille par joueur.", cooldown: teamCooldownMessage("other", null),
  pending: "Tu as déjà une candidature en attente pour cette famille.", closed: "Cette famille n’accepte pas les candidatures avec son mode actuel.", application_required: "Cette famille recrute sur candidature.", full: "Cette famille est complète.",
  missing: "Candidature ou famille introuvable.", forbidden: "Seuls le responsable de la famille et ses recruteurs peuvent décider.",
  guest_accepted: "Invitation acceptée : tu joueras ce tournoi avec cette famille, sans quitter la tienne.", guest_declined: "Invitation refusée.", guest_missing: "Invitation introuvable ou tournoi déjà lancé.",
  invalid: "Écris un message de 1 à 500 caractères.", rate: "Trop de demandes, réessaie dans une minute.",
  unavailable: "Les candidatures ne sont pas disponibles dans ta communauté.",
};
const STATUS_LABELS = { PENDING: "En attente", ACCEPTED: "Acceptée", DECLINED: "Refusée", WITHDRAWN: "Retirée", EXPIRED: "Expirée" } as const;

export default async function TeamApplicationsPage({ searchParams }: { searchParams: Promise<{ result?: string; until?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const communityId = await getTeamApplicationsCommunityId(user.id);
  if (!communityId) {
    return <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-8"><h1 className="text-2xl font-semibold">📨 Candidatures de famille</h1><Card className="text-sm text-muted">Les candidatures ne sont pas disponibles dans ta communauté.</Card><Link className="text-sm text-accent" href="/equipes">Voir les familles →</Link></main>;
  }
  const recruiters = isTeamRecruitersEnabled();
  const [{ result, until }, teams, mine, received, guestInvitations] = await Promise.all([
    searchParams,
    listCommunityTeams(user.id, communityId),
    listMyTeamApplications(user.id, communityId),
    listPendingApplicationsForLeader(user.id, communityId),
    recruiters ? listMyGuestInvitations(user.id, communityId) : Promise.resolve([]),
  ]);
  const pendingTeamIds = new Set(mine.filter(item => item.status === "PENDING").map(item => item.teamId));
  const openTeams = teams.filter(team => team.isRecruiting && team.recruitmentMode !== TeamRecruitmentMode.INVITE_ONLY && team.recruitmentMode !== TeamRecruitmentMode.CLOSED && team._count.members < teamCapacity(team.maxMembers) && !team.members.some(member => member.userId === user.id));
  const criteriaByTeam = await listTeamRecruitmentCriteria(user.id, communityId, openTeams.map((team) => team.id));
  const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <header>
        <Link href="/equipes" className="text-sm text-accent underline-offset-4 hover:underline">← Familles et aventures</Link>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">📨 Candidatures de famille</h1>
        <p className="mt-2 text-sm text-muted">Présente-toi au responsable d’une famille qui recrute. {recruiters ? "Le responsable et les recruteurs de la famille sont prévenus par message privé Discord ; sans réponse, ta candidature expire après 7 jours." : "Aucun ping ni message Discord n’est envoyé."}</p>
      </header>
      {result && RESULTS[result] && <p role="status" className="rounded-lg bg-accent/10 p-3 text-sm text-foreground">{cooldownResultMessage(result === "cooldown" ? "applicant_cooldown" : result, RESULTS[result], parseCooldownParam(until))}</p>}

      {received.length > 0 && <section aria-labelledby="received-title" className="grid gap-3">
        <h2 id="received-title" className="font-semibold text-foreground">Candidatures reçues ({received.length})</h2>
        {received.map(item => <Card key={item.id} className="grid gap-2">
          <p className="text-sm font-semibold text-foreground">{item.applicant.discordName} → {item.team.name}</p>
          <p className="whitespace-pre-wrap text-sm text-foreground">{item.message}</p>
          <p className="text-xs text-muted">{dateFormat.format(item.createdAt)}</p>
          <div className="flex flex-wrap gap-2">
            {(["accept", "decline"] as const).map(decision => <form key={decision} action={decideTeamApplicationAction}>
              <input type="hidden" name="applicationId" value={item.id} /><input type="hidden" name="decision" value={decision} />
              <Button type="submit" size="sm" variant={decision === "accept" ? "primary" : undefined}>{decision === "accept" ? "Accepter" : "Refuser"}</Button>
            </form>)}
          </div>
        </Card>)}
      </section>}

      {guestInvitations.length > 0 && <section aria-labelledby="guest-title" className="grid gap-3">
        <h2 id="guest-title" className="font-semibold text-foreground">Invitations à un tournoi ({guestInvitations.length})</h2>
        <p className="text-sm text-muted">Tu peux jouer un tournoi comme invité d’une autre famille sans quitter la tienne.</p>
        {guestInvitations.map(item => <Card key={item.id} className="grid gap-2">
          <p className="text-sm font-semibold text-foreground">{item.team.name} → {item.tournament.name}</p>
          {item.status === "ACCEPTED" ? <p className="text-xs text-muted">Invitation acceptée.</p> : <div className="flex flex-wrap gap-2">
            {(["accept", "decline"] as const).map(decision => <form key={decision} action={respondTeamGuestAction}>
              <input type="hidden" name="guestId" value={item.id} /><input type="hidden" name="decision" value={decision} />
              <Button type="submit" size="sm" variant={decision === "accept" ? "primary" : undefined}>{decision === "accept" ? "Accepter" : "Refuser"}</Button>
            </form>)}
          </div>}
        </Card>)}
      </section>}

      <section aria-labelledby="open-title" className="grid gap-3">
        <h2 id="open-title" className="font-semibold text-foreground">Familles qui recrutent ({openTeams.length})</h2>
        {openTeams.length === 0 ? <EmptyState icon="🧭" title="Aucune famille ne recrute pour le moment." /> : openTeams.map(team => <Card key={team.id} className="grid gap-2">
          <div><p className="font-semibold text-foreground">{team.name}</p><p className="text-sm text-muted">{teamGameLabel(team)} · {team.platform} · {team._count.members}/{teamCapacity(team.maxMembers)} joueurs</p></div>
          <p className="whitespace-pre-wrap text-sm text-foreground">{team.description}</p>
          <TeamCriteriaSummary criteria={criteriaByTeam.get(team.id)} />
          {pendingTeamIds.has(team.id) ? <p className="text-xs text-muted">Candidature en attente.</p> : <form action={applyToTeamAction} className="grid gap-2">
            <input type="hidden" name="teamId" value={team.id} />
            <label className="grid gap-1 text-sm text-foreground">Ta candidature<textarea name="message" required maxLength={TEAM_APPLICATION_MESSAGE_MAX} rows={3} placeholder="Qui es-tu, à quoi joues-tu, quand es-tu disponible ?" className="rounded-lg border border-border bg-background px-3 py-3 text-base" /></label>
            <Button type="submit" size="sm" variant="primary">Postuler</Button>
          </form>}
        </Card>)}
      </section>

      <section aria-labelledby="mine-title" className="grid gap-3">
        <h2 id="mine-title" className="font-semibold text-foreground">Mes candidatures</h2>
        {mine.length === 0 ? <p className="text-sm text-muted">Tu n’as encore postulé nulle part.</p> : mine.map(item => <Card key={item.id} className="grid gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-foreground">{item.team.name}</p><span className="text-xs text-muted">{STATUS_LABELS[item.status]} · {dateFormat.format(item.createdAt)}</span></div>
          <p className="whitespace-pre-wrap text-sm text-muted">{item.message}</p>
          {item.status === "PENDING" && <form action={withdrawTeamApplicationAction}><input type="hidden" name="applicationId" value={item.id} /><Button type="submit" size="sm">Retirer ma candidature</Button></form>}
        </Card>)}
      </section>
    </main>
  );
}
