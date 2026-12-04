import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { adminSelectableRoles, computeGameRoleWhitelist, gameRolesEnabled, listGuildRolesForAdmin } from "@/lib/discord-game-roles";
import { pageMetadata } from "@/lib/page-title";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { saveGameRoleListAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = pageMetadata("Rôles de jeu · Admin");

const RESULTS: Record<string, { ok: boolean; text: string }> = {
  saved: { ok: true, text: "Liste des rôles de jeu enregistrée." },
  reset: { ok: true, text: "Liste vidée : les rôles sous le séparateur « ━━ JEUX ━━ » sont proposés." },
  refused: { ok: false, text: "Enregistrement refusé : un rôle n’existe plus, a une permission, est géré par une intégration ou est réservé. Rien n’a été modifié." },
  discord: { ok: false, text: "Discord n’a pas répondu : rien n’a été modifié." },
  unavailable: { ok: false, text: "Cette communauté n’est pas active ou n’a pas de serveur Discord." },
  invalid: { ok: false, text: "Demande invalide." },
  rate: { ok: false, text: "Trop de demandes, réessaie dans une minute." },
};

/** Choix des rôles Discord existants proposés comme « rôles de jeu » (`/profil/roles`). Aucun rôle n'est créé. */
export default async function AdminGameRolesPage({ searchParams }: { searchParams: Promise<{ c?: string; r?: string }> }) {
  const admin = await requireAdmin();
  if (!admin) redirect("/");
  const { c, r } = await searchParams;
  const communities = await prisma.community.findMany({
    where: { status: "ACTIVE", discordGuildId: { not: null } },
    orderBy: { name: "asc" },
    select: { id: true, name: true, discordGuildId: true, gameRoleIds: true },
  });
  const community = communities.find((entry) => entry.id === c) ?? communities[0];
  const listed = community?.discordGuildId
    ? await listGuildRolesForAdmin(community.discordGuildId)
    : null;
  const selectable = listed?.ok ? adminSelectableRoles(listed.data.roles) : [];
  const effective = new Set(
    listed?.ok && community ? computeGameRoleWhitelist(listed.data.roles, community.gameRoleIds ?? []).map((role) => role.id) : [],
  );
  const configured = new Set(community?.gameRoleIds ?? []);
  const result = r ? RESULTS[r] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground sm:text-2xl">Rôles de jeu Discord</h1>
        <p className="mt-1 text-sm text-muted">
          Choisis les rôles Discord <strong>existants</strong> que les membres peuvent cocher sur « Mes rôles de jeu ». Aucun rôle n’est créé.
          Seuls les rôles sans aucune permission et non gérés par une intégration sont listés. Sans choix, les rôles sous le séparateur
          « ━━ JEUX ━━ » sont proposés.
        </p>
        <Link href="/admin" className="mt-2 inline-block text-sm font-medium text-accent hover:underline">← Administration</Link>
      </div>
      {!gameRolesEnabled() && (
        <p role="status" className="rounded-xl border border-border bg-surface px-4 py-3 text-sm text-muted">
          Le choix des rôles par les membres est éteint (interrupteur DISCORD_ROLE_COMMAND_ENABLED) : tu peux préparer la liste, elle ne sera visible qu’à l’allumage.
        </p>
      )}
      {result && (
        <p role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "text-foreground" : "text-destructive"}`}>{result.text}</p>
      )}
      {!community && <p className="text-sm text-muted">Aucune communauté active reliée à un serveur Discord.</p>}
      {community && communities.length > 1 && (
        <nav aria-label="Communautés" className="flex flex-wrap gap-2">
          {communities.map((entry) => (
            <Link
              key={entry.id}
              href={`/admin/roles-de-jeu?c=${encodeURIComponent(entry.id)}`}
              aria-current={entry.id === community.id ? "page" : undefined}
              className={`min-h-11 rounded-lg border px-3 py-2 text-sm ${entry.id === community.id ? "border-accent text-foreground" : "border-border text-muted"}`}
            >
              {entry.name}
            </Link>
          ))}
        </nav>
      )}
      {community && listed && !listed.ok && (
        <p role="alert" className="text-sm text-destructive">Les rôles du serveur sont illisibles pour le moment (bot Discord indisponible).</p>
      )}
      {community && listed?.ok && (
        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold text-foreground">{community.name}</h2>
          <p className="text-sm text-muted">
            {configured.size > 0
              ? `${effective.size} rôle(s) proposé(s) d’après la liste choisie.`
              : `Aucune liste choisie : ${effective.size} rôle(s) proposé(s) sous le séparateur « ━━ JEUX ━━ ».`}
          </p>
          <form action={saveGameRoleListAction} className="flex flex-col gap-4">
            <input type="hidden" name="communityId" value={community.id} />
            <ul className="grid gap-2 sm:grid-cols-2" aria-label="Rôles Discord sans permission">
              {selectable.map((role) => (
                <li key={role.id} className="min-w-0">
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground">
                    <input type="checkbox" name="role" value={role.id} defaultChecked={configured.has(role.id)} className="size-5 shrink-0 accent-[var(--accent)]" />
                    <span className="min-w-0 break-words font-medium">{role.name}</span>
                  </label>
                </li>
              ))}
            </ul>
            {selectable.length === 0 && <p className="text-sm text-muted">Aucun rôle sans permission n’existe sur ce serveur.</p>}
            <Button type="submit" className="w-full sm:w-auto">Enregistrer la liste</Button>
            <p className="text-xs text-muted">Aucune case cochée puis « Enregistrer » : retour au séparateur « ━━ JEUX ━━ ».</p>
          </form>
        </Card>
      )}
    </main>
  );
}
