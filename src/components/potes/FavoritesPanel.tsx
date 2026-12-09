import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { NewSessionLink, QuickInviteForm } from "@/components/potes/QuickInviteForm";
import { removePoteFavoriteAction } from "@/app/potes/favorites-actions";
import type { PoteFavoriteRow } from "@/lib/pote-favorites";
import type { QuickInviteSession } from "@/lib/pote-invites";
import { plural } from "@/lib/plural";

/**
 * « Mes favoris » sur `/potes` (POTE_FAVORITES_ENABLED) : mon petit cercle, épinglé par moi seul. Aucune demande
 * d'ami n'est envoyée, personne n'est prévenu, et aucun droit n'est accordé (profil privé, soirées privées).
 */
export function FavoritesPanel({ favorites, sessions }: { favorites: PoteFavoriteRow[]; sessions: QuickInviteSession[] }) {
  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-foreground">Mes favoris</h2>
        <span className="text-xs text-muted">{favorites.length} {plural(favorites.length, "favori")}</span>
      </div>
      <p className="mt-1 text-sm text-muted">
        Épingler ne prévient personne et ne change aucune permission : ni demande d’ami, ni accès à un profil privé
        ou à une soirée privée.
      </p>
      {favorites.length === 0 ? (
        <p className="mt-3 text-sm text-muted">
          Aucun favori pour l’instant. Utilise l’étoile dans la recherche ou sur la fiche d’un joueur pour l’ajouter ici.
        </p>
      ) : (
        <ul className="mt-3 grid min-w-0 grid-cols-1 gap-3" aria-label="Mes favoris">
          {favorites.map((favorite) => (
            <li key={favorite.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <span className="flex min-w-0 max-w-full items-center gap-2 text-sm text-foreground">
                <Avatar src={favorite.avatar} alt="" size={32} />
                <Link href={`/potes/${favorite.id}`} className="min-w-0 truncate font-medium hover:underline">{favorite.name}</Link>
              </span>
              <span className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                {sessions.length > 0 ? <QuickInviteForm guestId={favorite.id} sessions={sessions} /> : <NewSessionLink guestId={favorite.id} />}
                <form action={removePoteFavoriteAction}>
                  <input type="hidden" name="targetId" value={favorite.id} />
                  <Button type="submit" size="sm" variant="secondary" aria-label={`Retirer ${favorite.name} des favoris`}>
                    ★ Retirer
                  </Button>
                </form>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
