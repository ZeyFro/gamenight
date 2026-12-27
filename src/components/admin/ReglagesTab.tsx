import { prisma } from "@/lib/prisma";
import { ForceReloginCard } from "@/components/admin/ForceReloginCard";
import { revokeAdminAction } from "@/app/admin/reglages/actions";

const REVOKE_MESSAGES: Record<string, string> = {
  ok: "Administrateur révoqué : rôle retiré, sessions coupées. Retirer aussi son identifiant de ADMIN_DISCORD_IDS (docs/REVOCATION_ADMIN.md).",
  invalid: "Identifiant Discord invalide (chiffres uniquement).",
  self: "Tu ne peux pas te révoquer toi-même.",
  rate: "Trop de tentatives, réessaie dans quelques minutes.",
};

/** Onglet "Réglages" du hub /admin — actions globales exceptionnelles (pour l'instant, une seule : reconnexion forcée). */
export async function ReglagesTab({ revoke }: { revoke?: string } = {}) {
  // Seul le journal distingue la reconnexion globale : `forceReloginAt` est aussi écrit par une suppression de compte
  // ou une révocation (#1205). C'est un instant réel, affiché à l'heure de Paris.
  const lastTriggered = await prisma.sensitiveOperationLog.findFirst({
    where: { action: "auth.force_relogin", outcome: "ok" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  const lastTriggeredLabel = lastTriggered
    ? new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(lastTriggered.createdAt)
    : null;

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted">
        Actions globales exceptionnelles, à ne déclencher qu&apos;en
        connaissance de cause.
      </p>

      <ForceReloginCard lastTriggeredLabel={lastTriggeredLabel} />

      <form action={revokeAdminAction} className="flex flex-col gap-2 rounded-xl border border-border p-4">
        <h2 className="text-base font-semibold">Révoquer un administrateur</h2>
        <p className="text-sm text-muted">
          Retire le rôle en base, coupe ses sessions à la prochaine requête et neutralise sa présence dans ADMIN_DISCORD_IDS.
        </p>
        <label className="text-sm" htmlFor="revoke-discord-id">Identifiant Discord</label>
        <input id="revoke-discord-id" name="discordId" inputMode="numeric" pattern="[0-9]{5,25}" required className="rounded-lg border border-border bg-background px-3 py-2 text-base" />
        <button type="submit" className="self-start rounded-lg border border-border px-3 py-2 text-sm font-medium">Révoquer</button>
        {revoke && REVOKE_MESSAGES[revoke] && <p role="status" className="text-sm">{REVOKE_MESSAGES[revoke]}</p>}
      </form>
    </div>
  );
}
