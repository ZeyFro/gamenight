import Link from "next/link";
import { signIn } from "@/auth";
import { getCurrentUser } from "@/lib/current-user";
import { LoginLanding } from "@/components/app/LoginLanding";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { pageMetadata } from "@/lib/page-title";
import { loadTeamInviteLanding } from "@/lib/team-invite-link-flow";
import { teamInviteLinkPath } from "@/lib/team-invite-link";
import { cooldownResultMessage, parseCooldownParam } from "@/lib/team-cooldown";
import { joinTeamByLinkAction } from "./actions";

export const metadata = pageMetadata("Rejoindre une famille");

/** Refus affichés après « Rejoindre » ; le code vient de l'URL et n'est affiché que s'il figure ici. */
const RESULTS: Record<string, string> = {
  closed: "Le recrutement de cette famille est fermé : demande au chef de le rouvrir, puis réessaie avec le même lien.",
  application_required: "Cette famille recrute sur candidature : passe par l’onglet Candidatures de GameNight.",
  full: "Cette famille est complète.",
  missing: "Cette famille n’existe plus.",
  already: "Tu fais déjà partie de cette famille.",
  already_team: "Tu fais déjà partie d’une famille de cette communauté : quitte-la d’abord (page Familles), puis reviens avec ce lien.",
  cooldown: "",
  unavailable: "Les familles ne sont pas disponibles pour ton compte GameNight.",
};

const Shell = ({ children }: { children: React.ReactNode }) => (
  <main className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 py-8 sm:px-6 sm:py-12">{children}</main>
);

export default async function TeamInviteLinkPage({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ result?: string; until?: string }>;
}) {
  const [{ token }, { result, until }] = await Promise.all([params, searchParams]);
  const user = await getCurrentUser();
  if (!user) {
    return <LoginLanding><form action={async () => {
      "use server";
      // Chemin interne reconstruit depuis le jeton déjà au format attendu par la page ; jamais une URL fournie par le client.
      await signIn("discord", { redirectTo: teamInviteLinkPath(encodeURIComponent(token)) });
    }}><Button type="submit" variant="primary">Se connecter pour rejoindre la famille</Button></form></LoginLanding>;
  }

  const landing = await loadTeamInviteLanding(user.id, token);
  if (landing.status === "invalid" || landing.status === "missing") {
    return <Shell><h1 className="text-2xl font-semibold text-foreground">Lien d’invitation</h1><Card className="text-sm text-muted">Ce lien d’invitation n’est plus valable : demande un nouveau lien au chef de la famille.</Card><Link className="text-sm text-accent" href="/equipes">Voir les familles →</Link></Shell>;
  }
  if (landing.status === "rate") {
    return <Shell><h1 className="text-2xl font-semibold text-foreground">Lien d’invitation</h1><Card className="text-sm text-muted">Trop d’essais avec des liens invalides : réessaie dans un quart d’heure.</Card></Shell>;
  }
  if (landing.status === "unavailable") {
    return <Shell><h1 className="text-2xl font-semibold text-foreground">Lien d’invitation</h1><Card className="text-sm text-muted">Les familles ne sont pas disponibles pour ton compte GameNight : il faut être membre actif de la communauté de cette famille.</Card><Link className="text-sm text-accent" href="/equipes">Voir les familles →</Link></Shell>;
  }

  const message = result ? cooldownResultMessage(result, RESULTS[result], parseCooldownParam(until)) : undefined;
  return (
    <Shell>
      <h1 className="text-2xl font-semibold text-foreground">Rejoindre la famille {landing.teamName}</h1>
      {message && <p role="status" className="rounded-lg bg-accent/10 p-3 text-sm text-foreground">{message}</p>}
      <Card className="grid min-w-0 grid-cols-1 gap-3">
        <p className="min-w-0 break-words text-sm text-foreground">Tu es invité à rejoindre <strong>{landing.teamName}</strong> ({landing.members}/{landing.capacity} joueurs).</p>
        {landing.isMember ? <p className="text-sm text-muted">Tu fais déjà partie de cette famille.</p>
          : !landing.recruiting ? <p className="text-sm text-muted">Le recrutement de cette famille est fermé pour le moment.</p>
          : <form action={joinTeamByLinkAction} className="grid gap-2">
            <input type="hidden" name="token" value={token} />
            <Button type="submit" variant="primary">Rejoindre la famille {landing.teamName}</Button>
            <p className="text-xs text-muted">Une seule famille par joueur ; si tu quittes une famille, tu attends 7 jours avant d’en rejoindre une autre.</p>
          </form>}
      </Card>
      <Link className="text-sm text-accent" href="/equipes">Voir toutes les familles →</Link>
    </Shell>
  );
}
