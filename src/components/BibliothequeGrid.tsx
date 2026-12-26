"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { filterLocalGames } from "@/lib/game-search";
import Link from "next/link";
import Image from "next/image";
import { toggleGameCoop } from "@/app/actions";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { plural } from "@/lib/plural";
import { Stagger, StaggerItem } from "@/components/motion";
import { EditGameDialog } from "@/components/EditGameDialog";
import { RemoveGameConfirmDialog } from "@/components/RemoveGameConfirmDialog";

export interface BibliothequeGame {
  id: string;
  name: string;
  coverUrl: string | null;
  source: string;
  isCoop: boolean;
  minPlayers: number | null;
  maxPlayers: number | null;
  /** Comment CE user possède ce jeu (PERSONAL/FAMILY/MANUAL) — badge "Familial" si FAMILY. */
  ownershipSource?: string;
}

const SOURCE_LABELS: Record<string, string> = {
  STEAM: "Steam",
  IGDB: "IGDB",
  MANUAL: "Manuel",
};

const PAGE_SIZE = 30;

/**
 * Filtre et nombre affiché, gardés dans l'entrée d'historique : le retour arrière depuis une fiche les retrouve (donc la
 * position), une nouvelle visite repart de 30. `useSyncExternalStore` : rien au rendu serveur, la valeur ensuite.
 */
const noSubscribe = () => () => {};
const useHistoryValue = <T,>(key: string) =>
  useSyncExternalStore(noSubscribe, () => window.history.state?.[key] as T | undefined, () => undefined);

export function BibliothequeGrid({ games }: { games: BibliothequeGame[] }) {
  const savedFilter = useHistoryValue<string>("gnFilter");
  const savedShown = useHistoryValue<number>("gnShown");
  const [view, setView] = useState<{ filter: string; shown: number } | null>(null);
  if (!view && savedShown !== undefined) setView({ filter: savedFilter ?? "", shown: savedShown });
  const filter = view?.filter ?? "";
  const shown = view?.shown ?? PAGE_SIZE;
  // Sans liste de dépendances : Next réécrit l'état de l'entrée après un rafraîchissement, on le repose.
  useEffect(() => {
    if (view) window.history.replaceState({ ...window.history.state, gnFilter: view.filter, gnShown: view.shown }, "");
  });

  const filtered = useMemo(() => {
    return filterLocalGames(games, filter);
  }, [games, filter]);
  // Le filtre lit tous les jeux ; seul l'affichage est découpé.
  const remaining = filtered.length - shown;
  const grid = useRef<HTMLDivElement>(null);
  // Au dernier « Voir plus », le bouton disparaît : le focus passe au premier jeu ajouté au lieu de retomber sur la page.
  const focusAt = useRef<number | null>(null);
  useEffect(() => {
    if (focusAt.current === null) return;
    grid.current?.querySelectorAll<HTMLAnchorElement>(".gn-game-card > a")[focusAt.current]?.focus({ preventScroll: true });
    focusAt.current = null;
  }, [shown]);

  if (games.length === 0) {
    return (
      <Card>
        <p className="text-sm text-muted">
          Ta bibliothèque est vide pour l&apos;instant. Lie ton compte Steam
          depuis ton profil pour importer tes jeux, ou ajoute-en un
          manuellement.
        </p>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <input
        type="search"
        value={filter}
        onChange={(e) => setView({ filter: e.target.value, shown: PAGE_SIZE })}
        placeholder="Filtrer par nom…"
        aria-label="Filtrer la bibliothèque par nom"
        className="w-full rounded-lg border border-border bg-surface px-4 py-3 text-base text-foreground placeholder:text-faint focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      />

      {filtered.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">
            Aucun jeu ne correspond à « {filter} ».
          </p>
        </Card>
      ) : (
        <div ref={grid} className="flex flex-col items-center gap-4">
          <Stagger className="grid w-full grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4">
            {filtered.slice(0, shown).map((game) => (
              <StaggerItem key={game.id}>
                <GameCard game={game} />
              </StaggerItem>
            ))}
          </Stagger>
          {remaining > 0 && (
            <Button
              type="button"
              variant="secondary"
              fullWidthOnMobile
              onClick={() => {
                if (remaining <= PAGE_SIZE) focusAt.current = shown;
                setView({ filter, shown: shown + PAGE_SIZE });
              }}
            >
              Voir plus ({remaining} {plural(remaining, "restant")})
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function GameCard({ game }: { game: BibliothequeGame }) {
  return (
    <div className="gn-game-card card-glow relative flex flex-col overflow-hidden rounded-xl border border-border bg-surface transition-all duration-200">
      <Link href={`/jeux/${game.id}`} className="flex flex-1 flex-col">
        <div className="relative aspect-[2/3] w-full bg-surface-hover">
          {game.coverUrl && (
            <Image
              src={game.coverUrl}
              alt={game.name}
              fill
              sizes="(max-width: 640px) 50vw, 25vw"
              className="object-cover"
            />
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1.5 p-3 pb-1">
          <p className="text-sm font-medium text-foreground">{game.name}</p>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <Badge>{SOURCE_LABELS[game.source] ?? game.source}</Badge>
            {game.ownershipSource === "FAMILY" && (
              <Badge tone="accent">👨‍👩‍👧 Familial</Badge>
            )}
            {(game.minPlayers || game.maxPlayers) && (
              <span>
                {game.minPlayers ?? "?"}–{game.maxPlayers ?? "?"} joueurs
              </span>
            )}
            {game.isCoop && <span>· coop</span>}
          </div>
        </div>
      </Link>
      {/* Hors du <Link> exprès (Bug 2C, PR 32) : un <button> dans un <a>
          est invalide en HTML et déclencherait la navigation en plus du
          toggle au clic. */}
      <form action={toggleGameCoop} className="px-3 pb-2">
        <input type="hidden" name="gameId" value={game.id} />
        {/* Phase 2 mobile : le libellé en 11 px souligné était illisible et
            peu identifiable comme action. Pastille bordée en 12 px, même
            cible tactile de 44 px (gn-touch-target). */}
        <button
          type="submit"
          className="gn-touch-target gn-touch-target-end relative inline-flex min-h-8 items-center rounded-md border border-border px-2 text-xs text-muted transition-colors hover:border-accent hover:text-foreground"
        >
          {game.isCoop ? "Retirer coop" : "Marquer comme coop"}
        </button>
      </form>
      <div className="absolute top-1.5 right-1.5 flex gap-1.5 pointer-coarse:gap-2">
        <EditGameDialog game={game} />
        <RemoveGameConfirmDialog gameId={game.id} gameName={game.name} />
      </div>
    </div>
  );
}
