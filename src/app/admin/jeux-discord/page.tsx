import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin";
import { pageMetadata } from "@/lib/page-title";
import { isDiscordPlayEnabled } from "@/lib/discord-play-rules";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { decideDiscordGame } from "./actions";

export const metadata = pageMetadata("Jeux vus sur Discord · Admin");

/** R12 : noms de jeux affichés sur Discord que le catalogue ne reconnaît pas. Aucun nom de membre ici. */
export default async function DiscordGamesPage({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  if (!(await requireAdmin()) || !isDiscordPlayEnabled()) notFound();
  const [{ erreur }, pending, games] = await Promise.all([
    searchParams,
    prisma.discordGameName.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, take: 50 }),
    prisma.game.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold text-foreground">Jeux vus sur Discord</h1>
      <p className="text-sm text-muted">
        Ces noms ne rapportent pas d’XP tant que tu ne les as pas reliés à un jeu du catalogue (rien de rétroactif). Écarter un nom
        l’ignore pour toujours.
      </p>
      {erreur === "jeu" && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">Choisis un jeu du catalogue par son nom exact.</p>}
      {pending.length === 0 && <p className="text-sm text-muted">Rien à valider.</p>}
      <datalist id="catalogue">{games.map((game, i) => <option key={i} value={game.name} />)}</datalist>
      {pending.map(entry => (
        <Card key={entry.nameKey} className="flex flex-col gap-2">
          <p className="break-words font-semibold text-foreground">{entry.name}</p>
          <form action={decideDiscordGame} className="flex flex-col gap-2 sm:flex-row">
            <input type="hidden" name="nameKey" value={entry.nameKey} />
            <input name="jeu" list="catalogue" aria-label={`Jeu du catalogue pour ${entry.name}`} placeholder="Jeu du catalogue"
              className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" />
            <Button type="submit" name="decision" value="relier" variant="secondary">Relier</Button>
            <Button type="submit" name="decision" value="ecarter" variant="secondary">Écarter</Button>
          </form>
        </Card>
      ))}
    </div>
  );
}
