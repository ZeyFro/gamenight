import { plural } from "@/lib/plural";
import type { PoteAffinity } from "@/lib/pote-affinity";
import { formatAffinityPercent } from "@/lib/pote-affinity-format";

/** Affichage simple de l'affinité entre potes (R09), rendu seulement si le flag est allumé. */
export function PoteAffinityCard({ affinity }: { affinity: PoteAffinity }) {
  const { commonGames, commonCount, totalCount, viewerCount, poteCount } = affinity;
  const percentLabel = formatAffinityPercent(commonCount, totalCount);
  return (
    <section aria-labelledby="pote-affinity-title" className="rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="pote-affinity-title" className="font-semibold text-foreground">Affinité entre potes</h2>
        <p className="text-lg font-semibold text-accent">{percentLabel} en commun</p>
      </div>
      <p className="mt-1 text-xs text-muted">
        Calculé à partir des jeux possédés dans vos deux bibliothèques : {commonCount}{" "}
        {plural(commonCount, "jeu", "jeux")} en commun sur {totalCount} {plural(totalCount, "jeu différent", "jeux différents")} à vous deux
        {" "}({viewerCount} dans ta bibliothèque, {poteCount} dans la sienne).
      </p>
      {commonGames.length > 0 ? (
        <ul aria-label="Jeux en commun" className="mt-3 flex flex-wrap gap-2 text-sm">
          {commonGames.map((game) => (
            <li key={game.id} className="rounded-full border border-border px-2.5 py-1 text-foreground">
              {game.name}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted">Aucun jeu en commun pour le moment.</p>
      )}
    </section>
  );
}
