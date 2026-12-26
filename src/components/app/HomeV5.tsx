import type { ReactNode } from "react";
import Link from "next/link";
import type { HomeAvailability, HomeNextSession } from "@/components/app/HomeBlocks";
import { IdentityCard } from "@/components/app/IdentityCard";
import { TowerHero } from "@/components/app/TowerHero";
import { Avatar } from "@/components/ui/Avatar";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { HomePerson, HomeSessionDetails } from "@/lib/home-v5";
import type { Identity } from "@/lib/identity";
import { plural } from "@/lib/plural";
import { SESSION_STATUS_LABELS } from "@/lib/session-status";
import { CARDS_SOON } from "@/lib/tcg/booster-rules";
import { instantSessionPrefillHref } from "@/lib/tonight-rules";
import { formatDateFr } from "@/lib/wallclock";

function Panel({ id, title, pill, children }: { id: string; title: string; pill?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={id} className="text-xl font-bold">{title}</h2>
          {pill && <span className="gn-pill">{pill}</span>}
        </div>
        {children}
      </Card>
    </section>
  );
}

const twoDigits = (value: number) => String(value).padStart(2, "0");

function NextSession({ next, tonight, details }: { next: HomeNextSession | null; tonight: boolean; details: HomeSessionDetails | null }) {
  if (!next) {
    return (
      <Panel id="v5-prochaine" title="Prochaine soirée">
        <p className="text-sm text-muted">Aucune soirée prévue pour l’instant.</p>
        <ButtonLink href="/jouer-maintenant" prefetch={false} variant="primary" className="self-start">Lancer maintenant</ButtonLink>
      </Panel>
    );
  }
  const status = SESSION_STATUS_LABELS[next.status];
  const game = next.gameName ?? `${next.proposalCount} ${plural(next.proposalCount, "proposition")}`;
  return (
    <Panel id="v5-prochaine" title="Prochaine soirée" pill={tonight ? "Ce soir" : formatDateFr(next.date)}>
      <div className="flex items-center gap-3">
        {/* Les dates de soirée sont stockées en heure de Paris « murale » : lecture en UTC, sans conversion. */}
        <time dateTime={next.date.toISOString()} className="gn-date"><b>{twoDigits(next.date.getUTCHours())}</b>h {twoDigits(next.date.getUTCMinutes())}</time>
        <div className="min-w-0">
          <h3 className="font-bold break-words">{details?.name || game}</h3>
          {details?.name && <p className="text-sm text-muted break-words">{game}</p>}
          {details && <p className="text-sm text-muted">Organisée par {details.mine ? "toi" : details.organizer} · {details.participants} {plural(details.participants, "participant")}</p>}
          <p className="text-sm text-muted">{status.label}</p>
        </div>
      </div>
      <ButtonLink href={`/sessions/${next.id}`} variant="primary" className="self-start">{next.status === "VOTING" ? "Voter pour les jeux" : "Voir la soirée"}</ButtonLink>
    </Panel>
  );
}

function Available({ availability, people, viewerId }: { availability: HomeAvailability; people: HomePerson[]; viewerId: string }) {
  if (availability.mode === "week") {
    const { availableCount, totalUsers } = availability;
    return (
      <Panel id="v5-dispo" title="Dispo ce soir" pill={`${availableCount} ${plural(availableCount, "joueur")}`}>
        <p className="text-sm text-muted">{availableCount === 0 ? "Personne ne s’est encore déclaré dispo ce soir." : `${availableCount} ${plural(availableCount, "membre")} sur ${totalUsers} ${plural(availableCount, "dispo")} ce soir.`}</p>
        <ButtonLink href="/disponibilites" prefetch={false} className="self-start">Voir les dispos</ButtonLink>
      </Panel>
    );
  }
  return (
    <Panel id="v5-dispo" title="Dispo ce soir" pill={`${people.length} ${plural(people.length, "joueur")}`}>
      {people.length === 0 ? <p className="text-sm text-muted">Personne ne s’est encore déclaré dispo ce soir.</p> : (
        <ul className="gn-people">
          {people.map(({ id, name, avatar, color }) => (
            <li key={id}>
              <Link href={id === viewerId ? "/profil" : `/potes/${id}`} prefetch={false}>
                <div aria-hidden="true"><Avatar src={avatar} alt={name} size={48} ringColor={color} /></div>
                <span>{name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {availability.players.length > 0 && (
        <ul aria-label="Jeux proposés ce soir" className="flex flex-col gap-2 border-t border-border pt-4 text-sm">
          {availability.players.map((group) => {
            const others = group.players.filter((player) => player.id !== viewerId);
            return (
              <li key={group.gameId} className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="min-w-0 break-words"><b>{group.game}</b><span className="text-muted"> · {group.players.map((player) => player.name).join(", ")}</span></span>
                {others.length > 0 && <Link prefetch={false} className="inline-flex min-h-11 items-center font-semibold text-accent underline" href={instantSessionPrefillHref(group.gameId, others.map((player) => player.id))}>Jouer ensemble</Link>}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export interface HomeV5Props {
  viewerId: string;
  tonight: HomeNextSession | null;
  upcoming: HomeNextSession | null;
  details: HomeSessionDetails | null;
  availability: HomeAvailability;
  people: HomePerson[];
  identity: Identity;
  /** Boosters possédés ; `null` quand les cartes sont éteintes. */
  boosters: number | null;
  /** `false` : aucun booster ne peut s'ouvrir pour l'instant. */
  cardsAvailable: boolean;
  /** Blocs existants gardés sous les panneaux de la V5.2 : défi, votes, nouveautés. */
  children?: ReactNode;
}

/** Accueil V5.2. Le bloc « En ligne » de la maquette n'existe pas : aucune donnée fiable ne dit qui est connecté. */
export function HomeV5({ viewerId, tonight, upcoming, details, availability, people, identity, boosters, cardsAvailable, children }: HomeV5Props) {
  const available = availability.mode === "tonight" ? people.length : availability.availableCount;
  const iAmAvailable = availability.mode === "tonight" && availability.iAmAvailable;
  return (
    <div className="mx-auto flex w-full max-w-[1260px] flex-col gap-[18px] px-4 py-6 sm:px-6 lg:px-10">
      <TowerHero kicker="The Tower / Ce soir" title="On joue à quoi ?">
        <p>{available === 0 ? "Personne n’est encore dispo ce soir. Lance le mouvement !" : `${available} ${plural(available, "joueur est dispo", "joueurs sont dispos")} ce soir.`}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          {tonight
            ? <ButtonLink href={`/sessions/${tonight.id}`} variant="primary">Voir la soirée</ButtonLink>
            : <ButtonLink href="/jouer-maintenant" prefetch={false} variant="primary">Jouer maintenant</ButtonLink>}
          <ButtonLink href={availability.mode === "tonight" ? "/ce-soir" : "/disponibilites"} prefetch={false}>{iAmAvailable ? "✓ Dispo · Modifier" : "Je suis dispo"}</ButtonLink>
          <ButtonLink href="/sessions" prefetch={false}>Préparer une soirée</ButtonLink>
        </div>
      </TowerHero>
      <div className="gn-home-cols">
        <div className="gn-home-stack">
          <NextSession next={tonight ?? upcoming} tonight={Boolean(tonight)} details={details} />
          <Available availability={availability} people={people} viewerId={viewerId} />
        </div>
        <div className="gn-home-stack">
          <section aria-label="Mon profil">
            <Card className="flex flex-col gap-4">
              <IdentityCard identity={identity} />
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                <ButtonLink href="/profil">Mon profil</ButtonLink>
                <ButtonLink href="/profil/boutique" prefetch={false}>Boutique</ButtonLink>
              </div>
            </Card>
          </section>
          {boosters !== null && (
            <section aria-labelledby="v5-booster">
              <Card className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id="v5-booster" className="text-xl font-bold">Booster de la Tour</h2>
                  <p className="text-sm text-muted">{boosters === 0 ? "Aucun booster en réserve" : `${boosters} ${plural(boosters, "booster")} ${cardsAvailable ? "à ouvrir" : "en réserve"}`}{!cardsAvailable && `. ${CARDS_SOON}.`}</p>
                </div>
                <ButtonLink href="/cartes" prefetch={false} variant="primary">{boosters === 0 || !cardsAvailable ? "Mes cartes →" : "Ouvrir →"}</ButtonLink>
              </Card>
            </section>
          )}
        </div>
      </div>
      {children && <div className="gn-home-more">{children}</div>}
    </div>
  );
}
