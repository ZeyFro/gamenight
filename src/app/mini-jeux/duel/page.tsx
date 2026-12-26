import { notFound, redirect } from "next/navigation";
import { TcgCard } from "@/components/cartes/TcgCard";
import { DuelAnnouncer } from "@/components/mini-jeux/DuelAnnouncer";
import { DuelHand, NewDuelForm } from "@/components/mini-jeux/DuelControls";
import { MiniGamesFrame } from "@/components/mini-jeux/MiniGamesFrame";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { pageMetadata } from "@/lib/page-title";
import type { FinishedDuel } from "@/lib/mini-games/duel-service";
import { CARDS_SOON } from "@/lib/tcg/booster-rules";
import { rarityLabel } from "@/lib/tcg/rarity-display";
import { getDuelScreen } from "../reads";

export const metadata = pageMetadata("Duel de cartes");

const RESULT = { won: "Gagné", lost: "Perdu", draw: "Égalité" } as const;

function Round({ round, index, name }: { round: FinishedDuel["rounds"][number]; index: number; name: string }) {
  const known = "cardId" in round.theirs;
  return (
    <li className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-foreground">Manche {index + 1} : {RESULT[round.result]}</p>
      <div className="grid grid-cols-2 gap-2">
        <figure className="flex flex-col gap-1">
          <TcgCard card={round.mine} size="fill" />
          <figcaption className="text-xs text-muted">Toi : {rarityLabel(round.mine.rarity)}</figcaption>
        </figure>
        <figure className="flex flex-col gap-1">
          {"cardId" in round.theirs ? <TcgCard card={round.theirs} size="fill" /> : <TcgCard side="back" size="fill" />}
          <figcaption className="text-xs text-muted">{name} : {rarityLabel(round.theirs.rarity)}{known ? "" : " (carte que tu n'as pas)"}</figcaption>
        </figure>
      </div>
    </li>
  );
}

export default async function DuelPage() {
  const screen = await getDuelScreen();
  if (screen.state === "disabled") notFound();
  if (screen.state !== "ok") redirect("/");
  const { available, enoughCards, opponents, pending, finished } = screen;

  if (!available) {
    return (
      <MiniGamesFrame title="Duel de cartes" back>
        <Card><p className="text-muted">{CARDS_SOON}</p></Card>
      </MiniGamesFrame>
    );
  }

  return (
    <MiniGamesFrame title="Duel de cartes" back>
      <DuelAnnouncer>
      <p className="text-sm text-muted">3 manches, la carte la plus rare gagne. Rien n&apos;est mis en jeu : tu gardes toutes tes cartes.</p>

      {!enoughCards ? (
        <Card className="flex flex-col items-start gap-3">
          <p className="text-muted">Il te faut 3 cartes différentes pour jouer un duel.</p>
          <ButtonLink href="/cartes" variant="primary">Voir mes boosters</ButtonLink>
        </Card>
      ) : opponents.length === 0 ? (
        <p className="text-sm text-muted">Aucun pote à défier pour le moment.</p>
      ) : (
        <NewDuelForm opponents={opponents.map(({ id, name }) => ({ id, name }))} />
      )}

      <section aria-labelledby="duels-en-cours" className="flex flex-col gap-3">
        <h2 id="duels-en-cours" tabIndex={-1} className="font-semibold text-foreground">En cours</h2>
        {pending.length === 0 && <p className="text-sm text-muted">Aucun duel en cours.</p>}
        {pending.map((duel) => (
          <Card key={duel.id} className="flex flex-col gap-3">
            <h3 id={`duel-${duel.id}`} tabIndex={-1} data-state={duel.played ? "waiting" : "choose"} data-announce={`Ordre validé. En attente de ${duel.other.name}.`} className="font-semibold text-foreground">{duel.mine ? `Ton duel contre ${duel.other.name}` : `${duel.other.name} te défie`}</h3>
            <p className="text-sm text-muted">
              {duel.played ? `Ton ordre est validé. En attente de ${duel.other.name}.` : "Touche tes cartes dans l'ordre où tu veux les jouer."}
              {!duel.played && duel.otherPlayed ? ` ${duel.other.name} a déjà choisi.` : ""}
            </p>
            <DuelHand duelId={duel.id} hand={duel.hand} played={duel.played} cancelLabel={duel.mine ? "Annuler" : "Refuser"} />
          </Card>
        ))}
      </section>

      <section aria-labelledby="duels-finis" className="flex flex-col gap-3">
        <h2 id="duels-finis" className="font-semibold text-foreground">Derniers résultats</h2>
        {finished.length === 0 && <p className="text-sm text-muted">Aucun duel terminé.</p>}
        {finished.map((duel) => (
          <Card key={duel.id} className="flex flex-col gap-3">
            <h3 id={`duel-${duel.id}`} tabIndex={-1} data-state="done" data-announce={`Duel terminé : ${RESULT[duel.result]} contre ${duel.other.name}.`} className="font-semibold text-foreground">{RESULT[duel.result]} contre {duel.other.name}</h3>
            <ol className="grid gap-4 sm:grid-cols-3">
              {duel.rounds.map((round, i) => <Round key={i} round={round} index={i} name={duel.other.name} />)}
            </ol>
          </Card>
        ))}
      </section>
      </DuelAnnouncer>
    </MiniGamesFrame>
  );
}
