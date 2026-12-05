import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { getCommunityTeamsCommunityId, listCommunityTeams } from "@/lib/community-teams";
import { createCommunityTeamAction, joinCommunityTeamAction, leaveCommunityTeamAction, setCommunityTeamRecruitmentAction } from "./actions";
import { TeamBadge } from "./TeamBadge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { pageMetadata } from "@/lib/page-title";
import { GamePicker } from "./GamePicker";
import { teamGameLabel } from "@/lib/community-teams-rules";
import { isTeamApplicationsEnabled } from "@/lib/team-applications-rules";
import { teamRivalriesEnabled } from "@/lib/team-rivalries-rules";
import { loadTeamSpaceCaptainAlerts } from "@/lib/team-space-captain-alert";
import { listTeamRecruitmentCriteria } from "@/lib/team-recruitment-criteria";
import { TeamCriteriaSummary } from "./TeamCriteria";
import { loadTeamSpaceNotices } from "@/lib/team-space-notice";

export const metadata = pageMetadata("Équipes et aventures");

const RESULTS: Record<string, string> = {
  created: "Ton équipe est créée.", joined: "Tu as rejoint l’équipe.", already: "Tu fais déjà partie de cette équipe.",
  left: "Tu as quitté l’équipe.", dissolved_last_member: "Tu étais le dernier membre : l’équipe est dissoute et ses salons seront supprimés.", confirm_dissolution: "Tu es le dernier membre : coche « Confirmer la dissolution » pour quitter et dissoudre l’équipe.", active_challenges: "Impossible pour l’instant : un défi de cette équipe est encore en cours.", open_report_or_appeal: "Impossible de dissoudre : un signalement ou une contestation de cette équipe est encore ouvert.", leader: "Tu es seul dans l’équipe : tu ne peux la quitter qu’avec un successeur, ou en la dissolvant.",
  duplicate_name: "Une équipe de cette communauté porte déjà ce nom.", closed: "Le recrutement est fermé.", full: "Cette équipe est complète.", missing: "Équipe introuvable.",
  limit: "Limite atteinte : trois équipes créées par période de 24 heures.",
  already_team: "Tu es déjà membre d’une équipe de cette communauté.",
  cooldown: "Après un départ, tu dois attendre 7 jours avant de rejoindre une autre équipe.", invalid: "Vérifie les informations saisies.",
  invalid_game: "Choisis un jeu disponible.", rate: "Trop de demandes, réessaie dans une minute.",
  unavailable: "Les équipes ne sont pas activées ou tu n’es pas membre actif de cette communauté.",
};

export default async function CommunityTeamsPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const communityId = await getCommunityTeamsCommunityId(user.id);
  if (!communityId) {
    return <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-8"><h1 className="text-2xl font-semibold">🧭 Équipes et aventures</h1><Card className="text-sm text-muted">Les équipes ne sont pas activées dans ta communauté.</Card><Link className="text-sm text-accent" href="/jouer-maintenant">Trouver une partie spontanée →</Link></main>;
  }
  const [{ result }, games, teams] = await Promise.all([
    searchParams,
    prisma.game.findMany({ select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }] }),
    listCommunityTeams(user.id, communityId),
  ]);
  const criteriaByTeam = await listTeamRecruitmentCriteria(user.id, communityId, teams.map((team) => team.id));
  const spaceNotices = await loadTeamSpaceNotices(user.id, communityId, teams.filter((team) => team.members.some((member) => member.userId === user.id)).map((team) => team.id));
  const hasCaptainedTeam = teams.some((team) => (team.captainId ?? team.createdById) === user.id);
  const spaceAlerts = await loadTeamSpaceCaptainAlerts(user.id, communityId, teams.filter((team) => (team.captainId ?? team.createdById) === user.id).map((team) => team.id));

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <header>
        <h1 className="text-2xl font-semibold text-foreground">🧭 Équipes et aventures</h1>
        <p className="mt-2 text-sm text-muted">Monte un projet durable, recrute des compagnons et jouez à votre rythme. Aucun ping ni message Discord n’est envoyé.</p>
        {isTeamApplicationsEnabled() && <p className="mt-2 text-sm"><Link href="/equipes/candidatures" className="text-accent underline-offset-4 hover:underline">Candidatures d’équipe →</Link></p>}
      </header>
      {hasCaptainedTeam && <Link href="/equipes/gestion" className="text-sm font-medium text-accent hover:underline">
        Gérer mes équipes →
      </Link>}
      {result && RESULTS[result] && <p role="status" className="rounded-lg bg-accent/10 p-3 text-sm text-foreground">{RESULTS[result]}</p>}

      <Card>
        <h2 className="mb-3 font-semibold text-foreground">Lancer une aventure</h2>
        <form action={createCommunityTeamAction} className="grid min-w-0 grid-cols-1 gap-3">
          <GamePicker games={games} />
          <label className="grid gap-1 text-sm text-foreground">Nom de l’équipe ou du projet<input name="name" required minLength={3} maxLength={80} placeholder="Expédition Valheim" className="rounded-lg border border-border bg-background px-3 py-3 text-base" /></label>
          <label className="grid gap-1 text-sm text-foreground">Votre objectif<textarea name="description" required minLength={10} maxLength={1000} rows={3} placeholder="Construire une base et explorer ensemble pendant plusieurs semaines…" className="rounded-lg border border-border bg-background px-3 py-3 text-base" /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm text-foreground">Plateforme<input name="platform" required maxLength={40} placeholder="PC, PS5, cross-play…" className="rounded-lg border border-border bg-background px-3 py-3 text-base" /></label>
            <label className="grid gap-1 text-sm text-foreground">Taille totale de l’équipe (toi compris)<input name="maxMembers" type="number" required min={2} max={8} defaultValue={6} className="rounded-lg border border-border bg-background px-3 py-3 text-base" /></label>
          </div>
          <Button type="submit" variant="primary">Créer l’équipe</Button>
        </form>
      </Card>

      <section className="grid gap-3" aria-labelledby="teams-title">
        <h2 id="teams-title" className="font-semibold text-foreground">Aventures de la communauté ({teams.length})</h2>
        {teams.length === 0 ? <EmptyState icon="🧭" title="Aucune aventure en cours." /> : teams.map((team) => {
          const isMember = team.members.some((member) => member.userId === user.id);
          const leaderId = team.captainId ?? (team.createdBy.memberships.length ? team.createdById : team.members[0]?.userId);
          const leaderName = team.captain?.discordName ?? (team.createdBy.memberships.length ? team.createdBy.discordName : team.members[0]?.user.discordName ?? "aucun membre actif");
          const isLeader = leaderId === user.id;
          return <Card key={team.id} className="grid gap-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 break-words"><p className="font-semibold text-foreground"><TeamBadge color={team.color} emblem={team.emblem} />{team.name}</p><p className="text-sm text-muted">{teamGameLabel(team)} · {team.platform} · {team._count.members}/{team.maxMembers} joueurs</p></div>
              <span className="text-xs text-muted">{team.isRecruiting ? "Recrutement ouvert" : "Recrutement fermé"}</span>
            </div>
            <p className="whitespace-pre-wrap text-sm text-foreground">{team.description}</p>
            <TeamCriteriaSummary criteria={criteriaByTeam.get(team.id)} />
            {isLeader && spaceAlerts.get(team.id) && <p role="status" className="rounded-lg bg-accent/10 p-3 text-sm text-foreground">{spaceAlerts.get(team.id)!.message}</p>}
            <p className="text-xs text-muted">Responsable : {leaderName}</p>
            <p className="text-xs text-muted">Membres ({team._count.members}) : {team.members.map((member) => member.user.discordName).join(", ")}</p>
            {teamRivalriesEnabled() && <Link href={`/equipes/${team.id}/rivalites`} className="text-sm text-accent underline-offset-4 hover:underline">⚔️ Rivalités et historique</Link>}
            {isMember && spaceNotices.get(team.id) && <div className="grid gap-1 rounded-lg bg-accent/10 p-3 text-sm text-foreground">
              <p>Ton équipe a un salon texte et un vocal privés sur Discord.</p>
              <p className="flex flex-wrap gap-x-4 gap-y-1">
                <a href={spaceNotices.get(team.id)!.textUrl} target="_blank" rel="noopener noreferrer" className="break-words text-accent underline-offset-4 hover:underline">Salon texte →</a>
                {spaceNotices.get(team.id)!.voiceUrl && <a href={spaceNotices.get(team.id)!.voiceUrl!} target="_blank" rel="noopener noreferrer" className="break-words text-accent underline-offset-4 hover:underline">Salon vocal →</a>}
              </p>
            </div>}
            {isMember && <div className="grid gap-2 border-t border-border pt-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-foreground">Score de l’équipe</p>
                <p className="text-sm font-semibold text-accent">{team.xpScore.totalXp.toLocaleString("fr-FR")} XP</p>
              </div>
              <p className="text-xs text-muted">Somme de l’XP GameNight des membres actuels dans cette communauté.</p>
              <ol className="grid gap-1">
                {team.xpScore.members.map((member, index) => <li key={member.userId} className="flex justify-between gap-3 text-sm">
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
            {isLeader ? <div className="flex flex-wrap gap-2"><form action={setCommunityTeamRecruitmentAction}>
              <input type="hidden" name="teamId" value={team.id} /><input type="hidden" name="open" value={String(!team.isRecruiting)} />
              <Button type="submit" size="sm">{team.isRecruiting ? "Fermer le recrutement" : "Rouvrir le recrutement"}</Button>
            </form><form action={leaveCommunityTeamAction} className="flex flex-col gap-2">
              <input type="hidden" name="teamId" value={team.id} />
              <label className="flex items-center gap-2 text-xs text-muted">
                <input type="checkbox" name="confirm" value="dissolution" />
                Confirmer la dissolution si je suis le dernier membre
              </label>
              <Button type="submit" size="sm">Quitter l’équipe</Button>
            </form></div> : isMember ? <form action={leaveCommunityTeamAction} className="flex flex-col gap-2">
              <input type="hidden" name="teamId" value={team.id} />
              {/* D5 : le dernier membre ACTIF (capitaine ou non) doit pouvoir confirmer la dissolution,
                  sinon un membre seul dans une équipe dont le capitaine est inactif ne peut jamais partir. */}
              <label className="flex items-center gap-2 text-xs text-muted">
                <input type="checkbox" name="confirm" value="dissolution" />
                Confirmer la dissolution si je suis le dernier membre
              </label>
              <Button type="submit" size="sm">Quitter l’équipe</Button>
            </form> : team.isRecruiting && team._count.members < team.maxMembers ? <form action={joinCommunityTeamAction}>
              <input type="hidden" name="teamId" value={team.id} /><Button type="submit" size="sm" variant="primary">Rejoindre l’équipe</Button>
            </form> : null}
          </Card>;
        })}
      </section>
    </main>
  );
}
