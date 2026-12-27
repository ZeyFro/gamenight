import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { displayTeamTitle, TEAM_TITLE_MAX } from "@/lib/community-team-command-rules";
import { TEAM_SITE_INVITE_MESSAGES } from "@/lib/community-team-site-rules";
import type { ReceivedTeamInvitation } from "@/lib/community-team-site";
import { answerTeamInvitationAction, dissolveCommunityTeamAction, inviteToTeamAction, setTeamMemberTitleAction } from "./actions";

const field = "min-w-0 w-full rounded-lg border border-border bg-background px-3 py-3 text-base";

/** Invitations reçues (en attente, non expirées) : « Accepter » / « Refuser », mêmes règles que les boutons du MP Discord. */
export function ReceivedInvitations({ invitations }: { invitations: ReceivedTeamInvitation[] }) {
  if (invitations.length === 0) return null;
  const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" });
  return (
    <section aria-labelledby="invitations-title" className="grid grid-cols-1 gap-3">
      <h2 id="invitations-title" className="font-semibold text-foreground">Invitations reçues ({invitations.length})</h2>
      {invitations.map((invitation) => (
        <Card key={invitation.id} className="grid min-w-0 grid-cols-1 gap-2">
          <p className="min-w-0 break-words text-sm text-foreground">
            <strong>{invitation.invitedByName}</strong> t’invite à rejoindre <strong>{invitation.teamName}</strong>.
          </p>
          <p className="text-xs text-muted">Valable jusqu’au {date.format(invitation.expiresAt)}.</p>
          <form action={answerTeamInvitationAction} className="flex flex-wrap gap-2">
            <input type="hidden" name="invitationId" value={invitation.id} />
            <Button type="submit" name="decision" value="accept" size="sm" variant="primary">Accepter</Button>
            <Button type="submit" name="decision" value="decline" size="sm">Refuser</Button>
          </form>
        </Card>
      ))}
    </section>
  );
}

export interface PanelMember { userId: string; discordName: string; title: string | null }

/** Membres avec leurs titres (honorifiques : aucun droit). Le créateur seul voit le formulaire de titre. */
export function TeamMembersList({ teamId, members, leaderId, viewerIsCreator }: {
  teamId: string; members: PanelMember[]; leaderId: string | null; viewerIsCreator: boolean;
}) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2">
      <p className="text-xs font-medium text-muted">Membres ({members.length})</p>
      <ul className="grid min-w-0 grid-cols-1 gap-2">
        {members.map((member) => (
          <li key={member.userId} className="grid min-w-0 grid-cols-1 gap-2 text-sm">
            <p className="min-w-0 break-words text-foreground">
              {member.discordName} <span className="text-muted">· {displayTeamTitle(member.title, member.userId === leaderId)}</span>
            </p>
            {viewerIsCreator && (
              <form action={setTeamMemberTitleAction} className="flex min-w-0 flex-wrap gap-2">
                <input type="hidden" name="teamId" value={teamId} />
                <input type="hidden" name="memberId" value={member.userId} />
                <label className="grid min-w-0 flex-1 basis-40 grid-cols-1 gap-1 break-words text-xs text-muted">
                  Titre de {member.discordName}
                  <input name="title" list="team-title-suggestions" required maxLength={TEAM_TITLE_MAX} defaultValue={member.title ?? ""} placeholder="Chef, Adjoint, Membre ou texte libre" className={field} />
                </label>
                <Button type="submit" size="sm" className="self-end">Enregistrer</Button>
              </form>
            )}
          </li>
        ))}
      </ul>
      {viewerIsCreator && (
        <>
          <datalist id="team-title-suggestions"><option value="Chef" /><option value="Adjoint" /><option value="Membre" /></datalist>
          <p className="text-xs text-muted">Seul le créateur donne les titres. Ils sont honorifiques : ils ne donnent aucun droit.</p>
        </>
      )}
    </div>
  );
}

/** Invitation par un membre quelconque de l'équipe : choix d'un membre actif de la communauté sans équipe. */
export function TeamInviteForm({ candidates, dmAvailable }: { candidates: Array<{ id: string; discordName: string }>; dmAvailable: boolean }) {
  // Sans message privé, l'action refuse toute invitation : on le dit au lieu d'afficher un bouton sans effet.
  if (!dmAvailable) return <p className="border-t border-border pt-3 text-xs text-muted">{TEAM_SITE_INVITE_MESSAGES.delivery_off}</p>;
  return (
    <form action={inviteToTeamAction} className="grid min-w-0 gap-2 border-t border-border pt-3">
      <label className="grid min-w-0 grid-cols-1 gap-1 text-sm text-foreground">
        Inviter un membre de la communauté
        <select name="inviteeId" required defaultValue="" className={field} disabled={candidates.length === 0}>
          <option value="">{candidates.length === 0 ? "Personne à inviter pour le moment" : "Choisir un membre"}</option>
          {candidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.discordName}</option>)}
        </select>
      </label>
      <p className="text-xs text-muted">La personne reçoit un message privé et une invitation sur cette page (valable 7 jours).</p>
      <Button type="submit" size="sm" disabled={candidates.length === 0}>Envoyer l’invitation</Button>
    </form>
  );
}

/** Dissolution : visible du seul créateur ; le serveur revérifie le rôle (`authority: "creator"`). Confirmation obligatoire. */
export function TeamDissolveForm({ teamId }: { teamId: string }) {
  return (
    <details className="min-w-0 rounded-lg border border-border p-3">
      <summary className="cursor-pointer text-sm font-medium text-foreground">Dissoudre la famille (créateur)</summary>
      <form action={dissolveCommunityTeamAction} className="mt-3 grid min-w-0 gap-2">
        <input type="hidden" name="teamId" value={teamId} />
        <input type="hidden" name="from" value="equipes" />
        <p className="text-sm text-muted">Tous les membres sont retirés et le salon privé est supprimé. Impossible tant qu’un défi est en cours. Cette action est définitive.</p>
        <label className="flex items-start gap-2 text-sm text-foreground">
          <input type="checkbox" name="confirm" value="DISSOLVE" required className="mt-1" />
          <span>Je confirme la dissolution de cette famille.</span>
        </label>
        <Button type="submit" size="sm" variant="destructive">Dissoudre la famille</Button>
      </form>
    </details>
  );
}
