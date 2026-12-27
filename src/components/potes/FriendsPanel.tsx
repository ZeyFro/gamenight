import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  cancelFriendRequestAction,
  removeFriendAction,
  respondFriendRequestAction,
  sendFriendRequestAction,
} from "@/app/potes/friends-actions";
import { addPoteFavoriteAction } from "@/app/potes/favorites-actions";
import { FRIEND_RELATION_LABELS, FRIEND_SEARCH_MAX_LENGTH, FRIEND_SEARCH_MIN_LENGTH } from "@/lib/friends-rules";
import type { FriendRequestRow } from "@/lib/friends";
import type { DirectoryPage } from "@/lib/pote-directory";

export function FriendsPanel({
  incoming,
  outgoing,
  directory,
  favoritesEnabled = false,
}: {
  incoming: FriendRequestRow[];
  outgoing: FriendRequestRow[];
  directory: DirectoryPage | null;
  favoritesEnabled?: boolean;
}) {
  const query = directory?.query ?? "";
  const hits = directory?.hits ?? null;
  return (
    <>
      {incoming.length > 0 && (
        <Card>
          <h2 className="font-semibold text-foreground">Demandes reçues</h2>
          <ul className="mt-3 grid min-w-0 grid-cols-1 gap-3" aria-label="Demandes d’ami reçues">
            {incoming.map((request) => (
              <li key={request.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                <span className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-sm text-foreground">
                  <Avatar src={request.avatar} alt="" size={32} />
                  <Link href={`/potes/${request.userId}`} className="min-w-0 truncate font-medium hover:underline">{request.name}</Link>
                  <span className="text-muted">veut devenir ton ami</span>
                </span>
                <span className="flex gap-2">
                  <form action={respondFriendRequestAction}>
                    <input type="hidden" name="requestId" value={request.id} />
                    <input type="hidden" name="decision" value="accept" />
                    <Button type="submit" size="sm">Accepter</Button>
                  </form>
                  <form action={respondFriendRequestAction}>
                    <input type="hidden" name="requestId" value={request.id} />
                    <input type="hidden" name="decision" value="decline" />
                    <Button type="submit" size="sm" variant="secondary">Refuser</Button>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {outgoing.length > 0 && (
        <Card>
          <h2 className="font-semibold text-foreground">Demandes envoyées</h2>
          <ul className="mt-3 grid min-w-0 grid-cols-1 gap-3" aria-label="Demandes d’ami envoyées">
            {outgoing.map((request) => (
              <li key={request.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                <span className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-sm text-foreground">
                  <Avatar src={request.avatar} alt="" size={32} />
                  <span className="min-w-0 truncate font-medium">{request.name}</span>
                  <span className="text-muted">en attente</span>
                </span>
                <form action={cancelFriendRequestAction}>
                  <input type="hidden" name="requestId" value={request.id} />
                  <Button type="submit" size="sm" variant="secondary">Annuler</Button>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="font-semibold text-foreground">Tous les membres</h2>
        <p className="mt-1 text-sm text-muted">Tous les membres actifs de ton serveur, triés par pseudo. Cherche par pseudo pour filtrer cette liste. Les profils masqués ne sont jamais listés.</p>
        <form action="/potes" method="get" className="mt-3 flex flex-wrap items-end gap-3">
          <label className="grid min-w-0 max-w-full grid-cols-1 gap-1 text-sm">Pseudo
            <input
              type="search"
              name="q"
              defaultValue={query}
              minLength={FRIEND_SEARCH_MIN_LENGTH}
              maxLength={FRIEND_SEARCH_MAX_LENGTH}
              autoComplete="off"
              className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-base"
            />
          </label>
          <Button type="submit" size="sm">Chercher</Button>
        </form>
        {directory && directory.total === 0 && query && (
          <p className="mt-3 text-sm text-muted">Aucun membre trouvé pour « {query} ».</p>
        )}
        {hits && hits.length > 0 && (
          <>
            <ul className="mt-3 grid min-w-0 grid-cols-1 gap-3" aria-label="Membres du serveur">
              {hits.map((hit) => (
                <li key={hit.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                  <span className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-sm text-foreground">
                    <Avatar src={hit.avatar} alt="" size={32} />
                    <Link href={`/potes/${hit.id}`} className="min-w-0 truncate font-medium hover:underline">{hit.name}</Link>
                  </span>
                  <span className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                    <a
                      href={`https://discord.com/users/${hit.discordId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-medium text-accent hover:underline"
                    >
                      Discord
                    </a>
                    {hit.relation === "pending_received" && (
                      <span className="text-sm text-muted">{FRIEND_RELATION_LABELS.pending_received} : réponds dans « Demandes reçues »</span>
                    )}
                    {hit.relation === "none" ? (
                      <form action={sendFriendRequestAction}>
                        <input type="hidden" name="targetId" value={hit.id} />
                        <Button type="submit" size="sm">Ajouter</Button>
                      </form>
                    ) : hit.relation === "friend" ? (
                      <>
                        <span className="text-sm text-muted">Déjà ami</span>
                        {/* Deux temps sans script : le retrait ne part qu'après « Confirmer ». */}
                        <details className="min-w-0 max-w-full">
                          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-muted hover:text-foreground" aria-label={`Retirer ${hit.name} des amis`}>Retirer des amis</summary>
                          <form action={removeFriendAction}>
                            <input type="hidden" name="friendId" value={hit.id} />
                            <Button type="submit" size="sm" variant="secondary" aria-label={`Confirmer le retrait de ${hit.name}`}>Confirmer le retrait</Button>
                          </form>
                        </details>
                      </>
                    ) : (
                      <Button type="button" size="sm" disabled title={FRIEND_RELATION_LABELS[hit.relation]}>{hit.relation === "friend" || hit.relation === "pending_sent" ? FRIEND_RELATION_LABELS[hit.relation] : "Ajouter"}</Button>
                    )}
                    {favoritesEnabled && !hit.favorite && (
                      <form action={addPoteFavoriteAction}>
                        <input type="hidden" name="targetId" value={hit.id} />
                        <Button type="submit" size="sm" variant="secondary" aria-label={`Ajouter ${hit.name} aux favoris`}>
                          ☆ Favori
                        </Button>
                      </form>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {directory && directory.pageCount > 1 && (
              <nav className="mt-3 flex items-center gap-2 text-sm">
                {directory.page > 1 && (
                  <Link href={`/potes?q=${encodeURIComponent(directory.query)}&page=${directory.page - 1}`} className="text-accent">← Précédent</Link>
                )}
                <span className="text-muted">Page {directory.page} / {directory.pageCount}</span>
                {directory.page < directory.pageCount && (
                  <Link href={`/potes?q=${encodeURIComponent(directory.query)}&page=${directory.page + 1}`} className="text-accent">Suivant →</Link>
                )}
              </nav>
            )}
          </>
        )}
      </Card>
    </>
  );
}
