import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LibraryTabs } from "@/components/LibraryTabs";
import { MiniGamesFrame } from "@/components/mini-jeux/MiniGamesFrame";
import { getCurrentUser } from "@/lib/current-user";
import { isMiniGamesEnabled } from "@/lib/mini-games/config";
import { pageMetadata } from "@/lib/page-title";
import { isV6Enabled } from "@/lib/v6";

export const metadata = pageMetadata("Mini-jeux");

const GAMES = [
  { href: "/mini-jeux/quiz", title: "Quiz du jour", text: "5 questions jeux vidéo, les mêmes pour tout le serveur. Compare ton score avec tes potes." },
  { href: "/mini-jeux/duel", title: "Duel de cartes", text: "3 cartes tirées de ta collection, tu choisis leur ordre en secret. Tu ne perds aucune carte." },
];

export default async function MiniGamesPage() {
  if (!isMiniGamesEnabled()) notFound();
  if (!(await getCurrentUser())) redirect("/");
  return (
    <MiniGamesFrame title="Mini-jeux">
      {/* Onglet de « Jeux » dans le menu V6. */}
      {isV6Enabled() && <LibraryTabs active="mini-jeux" />}
      <p className="text-sm text-muted">Juste pour le plaisir : ces jeux ne rapportent ni XP ni récompense.</p>
      <ul className="grid gap-4 sm:grid-cols-2">
        {GAMES.map((game) => (
          <li key={game.href}>
            <Link href={game.href} className="block h-full rounded-xl border-2 border-border bg-surface p-6 hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              <h2 className="text-lg font-semibold text-foreground">{game.title}</h2>
              <p className="mt-2 text-sm text-muted">{game.text}</p>
            </Link>
          </li>
        ))}
      </ul>
    </MiniGamesFrame>
  );
}
