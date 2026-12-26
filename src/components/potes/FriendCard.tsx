import Link from "next/link";
import { plural } from "@/lib/plural";
import type { FriendCardData } from "@/lib/friend-card";
import { FRIEND_TIERS } from "@/lib/friend-card-rules";
import { getProfileCosmetic } from "@/lib/profile-cosmetics";

/** La carte se colore davantage à chaque palier. */
const LOOKS = ["border-border bg-surface", "border-accent/40 bg-surface", "border-accent bg-accent/5", "border-accent bg-gradient-to-br from-accent/20 to-surface"];

const day = (value: Date, timeZone: string) => value.toLocaleDateString("fr-FR", { timeZone, day: "numeric", month: "long", year: "numeric" });

/** Carte d'amitié (R09). L'appelant ne la rend que si `loadFriendCard` a répondu. */
export function FriendCard({ card, friendName }: { card: FriendCardData; friendName: string }) {
  const tier = FRIEND_TIERS[card.tierIndex];
  const next = FRIEND_TIERS[card.tierIndex + 1];
  const missing = next ? next.min - card.evenings : 0;
  return (
    <section aria-labelledby="friend-card-title" data-tier={card.tierIndex} className={`rounded-xl border p-4 ${LOOKS[card.tierIndex]}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="friend-card-title" className="font-semibold text-foreground">Carte d’amitié avec {friendName}</h2>
        <p className="text-lg font-semibold text-accent">{tier.name}</p>
      </div>
      <p className="mt-1 text-sm text-foreground">
        {card.evenings === 0 ? "Pas encore de soirée ensemble." : `${card.evenings} ${plural(card.evenings, "soirée", "soirées")} ensemble.`}
      </p>
      <p className="text-xs text-muted">
        {card.lastDay && <>La dernière le {day(new Date(`${card.lastDay}T00:00:00Z`), "UTC")}. </>}
        {card.friendsSince && <>Amis depuis le {day(card.friendsSince, "Europe/Paris")}.</>}
      </p>

      {next ? (
        <div className="mt-3">
          <div
            role="progressbar"
            aria-label={`Progression vers ${next.name}`}
            aria-valuemin={0}
            aria-valuemax={next.min}
            aria-valuenow={card.evenings}
            aria-valuetext={`${card.evenings} sur ${next.min} soirées`}
            className="h-2 overflow-hidden rounded-full bg-border"
          >
            <div className="h-full bg-accent" style={{ width: `${(card.evenings * 100) / next.min}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted">
            Encore {missing} {plural(missing, "soirée", "soirées")} pour devenir « {next.name} ».
          </p>
        </div>
      ) : (
        <p className="mt-3 text-xs text-muted">Vous avez atteint le dernier palier.</p>
      )}

      <ol aria-label="Paliers de la carte" className="mt-3 grid gap-2 sm:grid-cols-2">
        {FRIEND_TIERS.map((step, index) => {
          const reached = index <= card.tierIndex;
          const title = card.titles ? getProfileCosmetic(step.titleId) : null;
          return (
            <li key={step.name} aria-current={index === card.tierIndex ? "step" : undefined} className={`rounded-lg border px-3 py-2 text-sm ${reached ? "border-accent/60" : "border-border"}`}>
              <span className="block font-medium text-foreground">{step.name}</span>
              <span className="block text-xs text-muted">
                {step.min === 0 ? "Dès que vous êtes amis" : `${step.min} soirées`} · {reached ? "atteint" : "à venir"}
              </span>
              {title && <span className="block text-xs text-muted">{reached ? "Titre gagné à deux" : "Titre à gagner à deux"} : {title.name}</span>}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-xs text-muted">
        Compte les soirées passées où vos résultats ont été confirmés, au plus une par jour de saisie. Un palier atteint ne se perd pas en cas d’absence.
      </p>
      {card.titles && card.tierIndex > 0 && (
        <Link href="/profil/personnalisation" className="gn-touch-target relative mt-2 inline-block text-sm text-accent hover:underline">
          Porter un titre gagné
        </Link>
      )}
    </section>
  );
}
