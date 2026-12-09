import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { quickInvitePoteAction } from "@/app/potes/invite-actions";
import type { QuickInviteSession } from "@/lib/pote-invites";
import { formatDateTimeFr } from "@/lib/wallclock";

/**
 * Invitation rapide à une de MES soirées, depuis Potes. Aucun accès n'est accordé par un favori ou une amitié :
 * l'invitation créée reste la seule porte d'entrée d'une soirée privée.
 */
export function QuickInviteForm({ guestId, sessions }: { guestId: string; sessions: QuickInviteSession[] }) {
  if (sessions.length === 0) return null;
  return (
    <form action={quickInvitePoteAction} className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
      <input type="hidden" name="guestUserId" value={guestId} />
      <select
        name="sessionId"
        aria-label="Soirée à laquelle inviter"
        className="min-w-0 max-w-full truncate rounded-lg border border-border bg-background px-2 py-1 text-xs"
      >
        {sessions.map((session) => (
          <option key={session.id} value={session.id}>
            {session.name ?? "Soirée"} · {formatDateTimeFr(session.date)}
          </option>
        ))}
      </select>
      <Button type="submit" size="sm" variant="secondary">Inviter</Button>
    </form>
  );
}

/** Lien de repli vers le vrai formulaire, avec le pote proposé présélectionné. */
export function NewSessionLink({ guestId }: { guestId: string }) {
  return (
    <Link href={`/sessions?notifyUserId=${encodeURIComponent(guestId)}#nouvelle-soiree`} className="text-xs text-accent hover:underline">
      Créer une soirée pour pouvoir inviter
    </Link>
  );
}
