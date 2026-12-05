import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { loadGameRolesView } from "@/lib/discord-game-roles";
import { pageMetadata } from "@/lib/page-title";
import { Card } from "@/components/ui/Card";
import { GameRolesForm } from "@/components/GameRolesForm";

export const dynamic = "force-dynamic";
export const metadata = pageMetadata("Mes rôles de jeu");

/**
 * Choix des rôles de jeu Discord depuis GameNight (à la place des réactions). L'état affiché est lu SUR DISCORD
 * (le membre a le rôle ou non). Fonctionnalité éteinte (`DISCORD_ROLE_COMMAND_ENABLED` différent de `true`) ou bot
 * indisponible : page lisible avec une explication, aucune action.
 */
export default async function GameRolesPage() {
  const user = await getCurrentUser({ recordActivity: false });
  if (!user) redirect("/");
  const view = await loadGameRolesView(user.id);

  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Mes rôles de jeu</h2>
        <p className="mt-1 text-sm text-muted">
          Coche les jeux qui t’intéressent : le rôle correspondant est ajouté (ou retiré) sur le serveur Discord, comme avec les
          anciennes réactions.
        </p>
      </div>
      {view.status === "disabled" && (
        <p role="status" className="rounded-xl border border-border bg-background px-4 py-3 text-sm text-muted">
          Le choix des rôles de jeu n’est pas encore ouvert. Tu pourras cocher tes rôles ici dès son ouverture ; en attendant, rien ne change sur Discord.
        </p>
      )}
      {view.status === "no_community" && (
        <p role="status" className="rounded-xl border border-border bg-background px-4 py-3 text-sm text-muted">
          Cette page demande d’être membre actif d’une communauté GameNight reliée à un serveur Discord.
        </p>
      )}
      {view.status === "unavailable" && (
        <p role="alert" className="rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground">
          Impossible de lire tes rôles sur Discord pour le moment. {view.message} Aucune modification n’est possible tant que Discord n’est pas joignable.
        </p>
      )}
      {view.status === "ready" && view.rows.length === 0 && (
        <p role="status" className="rounded-xl border border-border bg-background px-4 py-3 text-sm text-muted">
          Aucun rôle de jeu n’est proposé pour le moment. Un administrateur peut les choisir dans l’administration.
        </p>
      )}
      {view.status === "ready" && view.rows.length > 0 && <GameRolesForm rows={view.rows} />}
    </Card>
  );
}
