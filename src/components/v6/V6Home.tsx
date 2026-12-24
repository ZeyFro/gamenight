import type { ReactNode } from "react";
import "./v6-accueil.css";
import Image from "next/image";
import Link from "next/link";
import { initialsOf } from "@/components/auras/AuraPortrait";
import { TowerHero } from "@/components/app/TowerHero";
import { IdentityCard } from "@/components/app/IdentityCard";
import { WhatsNewSeenMarker } from "@/components/app/WhatsNewSeenMarker";
import { BoosterPackArt } from "@/components/cartes/TowerArt";
import { TargetIcon } from "@/components/icons";
import { Avatar } from "@/components/ui/Avatar";
import { ButtonLink } from "@/components/ui/Button";
import type { Identity } from "@/lib/identity";
import type { MissionSummary } from "@/lib/missions/mission-service";
import { plural } from "@/lib/plural";
import { CARDS_SOON } from "@/lib/tcg/booster-rules";
import { instantSessionPrefillHref } from "@/lib/tonight-rules";
import { Cover } from "./V6Cover";
import { V6Photo } from "./V6Photo";
import { V6Votes, type HomeProposal } from "./V6Votes";

export { Cover };
export type { HomeProposal };

export interface HomeSession {
  id: string;
  name: string | null;
  /** « Ce soir » ou la date. */
  when: string;
  /** Heure de Paris telle qu'elle est enregistrée, sur deux chiffres. */
  hour: string;
  minute: string;
  /** « toi » pour le créateur. */
  organizer: string;
  participants: number;
  /** `open` : on peut voter. `closed` : vote terminé, résultat pas encore tombé. `scheduled` : soirée prévue. */
  state: "open" | "closed" | "scheduled";
  decidedGame: { name: string; cover: string | null } | null;
  proposals: HomeProposal[];
}
export interface HomeFriend { id: string; name: string; avatar: string | null; color: string; since: string | null }
export interface HomeNews { key: string; title: string; text: string; href: string; isNew: boolean }

export interface V6HomeProps {
  viewerId: string;
  identity: Identity;
  session: HomeSession | null;
  /** `friends` est `null` sans « Qui joue ce soir ? » : seul le nombre de dispos de la semaine est connu. */
  availability: { count: number; totalUsers: number; friends: HomeFriend[] | null; games: { game: string; gameId: string; players: { id: string; name: string }[] }[]; iAmAvailable: boolean };
  /** `null` : cartes éteintes. */
  boosters: { count: number; cardsPerBooster: number; cardsAvailable: boolean } | null;
  /** `null` : missions éteintes. */
  missions: MissionSummary | null;
  news: HomeNews[];
  /** Nouveauté publique la plus récente, pour éteindre la pastille du menu. */
  newsLatestAt: string | null;
  /** Blocs de l'accueil actuel sans équivalent dans la maquette. */
  children?: ReactNode;
}

const FRIENDS_SHOWN = 12;

/** Accueil V6 : bannière, prochaine soirée, joueurs dispos, puis le reste. Deux colonnes de même hauteur, jamais de trou. */
export function V6Home({ viewerId, identity, session, availability, boosters, missions, news, newsLatestAt, children }: V6HomeProps) {
  const { count, friends, games, iAmAvailable } = availability;
  const tonightHref = friends ? "/ce-soir" : "/disponibilites";
  return (
    <div className="v6-page">
      <TowerHero kicker="The Tower / Ce soir" title="On joue à quoi ?">
        <p>{count === 0 ? "Personne n’est encore dispo ce soir. Lance le mouvement !" : `${count} ${plural(count, "joueur est dispo", "joueurs sont dispos")} ce soir.`}</p>
        <div className="v6-row">
          <ButtonLink href="/jouer-maintenant" prefetch={false} variant="primary">Jouer maintenant</ButtonLink>
          <ButtonLink href={tonightHref} prefetch={false}>{iAmAvailable ? <>✓ Tu es dispo<span className="sr-only"> : modifier ou retirer</span></> : "Je suis dispo"}</ButtonLink>
        </div>
      </TowerHero>

      <div className="v6-home">
        <div className="v6-stack">
          <Panel title="Prochaine soirée" aside={session && <span className="gn-pill">{session.when}</span>}>
            {session ? <NextSession session={session} /> : <>
              <p className="v6-muted">Aucune soirée prévue.</p>
              <div className="v6-row"><ButtonLink href="/sessions" variant="primary">Préparer une soirée</ButtonLink></div>
            </>}
          </Panel>
          <Panel title="Dispo ce soir" aside={<span className="gn-pill">{count} {plural(count, "joueur")}</span>}>
            {friends ? <Friends friends={friends} viewerId={viewerId} iAmAvailable={iAmAvailable} /> : <>
              <p className="v6-muted">{count === 0 ? "Personne ne s’est encore déclaré dispo ce soir." : `${count} ${plural(count, "membre")} sur ${availability.totalUsers} ${plural(count, "dispo")} ce soir.`}</p>
              <Link className="v6-link" href="/disponibilites" prefetch={false}>Voir ou modifier les dispos</Link>
            </>}
          </Panel>
        </div>
        <div className="v6-stack">
          <section aria-label="Mon profil" className="gn-card v6-card v6-me"><IdentityCard identity={identity} photo={<ProfilePhoto name={identity.name} src={identity.avatar} />}><Link className="v6-me-link" href="/profil">Voir mon profil</Link></IdentityCard></section>
          {boosters && (
            <Link href="/cartes" className="gn-card v6-card v6-booster">
              <BoosterPackArt className="v6-booster-art" />
              <span><b>{boosters.count === 0 ? "Aucun booster" : `${boosters.count} ${plural(boosters.count, "booster")}`} {boosters.cardsAvailable ? "à ouvrir" : "en réserve"}</b><small>{boosters.cardsAvailable ? `${boosters.cardsPerBooster} ${plural(boosters.cardsPerBooster, "carte")} par booster` : `${CARDS_SOON}.`}</small></span>
              <span className="v6-go" aria-hidden="true">→</span>
            </Link>
          )}
          {missions && (
            <Link href="/missions" className="gn-card v6-card v6-mission">
              {missions.total > 0 ? <Ring value={missions.done / missions.total}>{missions.done}/{missions.total}</Ring> : <Ring value={0}><TargetIcon className="h-5 w-5" /></Ring>}
              <span><b>{missions.chestReady ? "Un coffre t’attend" : "Missions du jour"}</b><small>{missionText(missions)}</small></span>
              <span className="v6-go" aria-hidden="true">→</span>
            </Link>
          )}
        </div>
      </div>

      {news.length > 0 && (
        <Panel title="Du nouveau dans la Tour">
          {newsLatestAt && <WhatsNewSeenMarker latestAt={newsLatestAt} />}
          <ul className="v6-news">{news.map((n) => <li key={n.key}><Link href={n.href} prefetch={false}><b>{n.title}</b><small>{n.isNew && <span className="v6-new">Nouveau · </span>}{n.text}</small></Link></li>)}</ul>
        </Panel>
      )}

      <div className="v6-home-more">
        {games.length > 0 && (
          <Panel title="Jouer ensemble">
            <ul className="v6-together">
              {games.map((group) => {
                const others = group.players.filter((player) => player.id !== viewerId);
                return (
                  <li key={group.gameId}>
                    <span><b>{group.game}</b><small>{group.players.map((player) => player.name).join(", ")}</small></span>
                    {others.length > 0 && <Link className="v6-link" prefetch={false} href={instantSessionPrefillHref(group.gameId, others.map((player) => player.id))} aria-label={`Jouer ensemble à ${group.game}`}>Jouer ensemble</Link>}
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}
        {children}
      </div>
    </div>
  );
}

function missionText({ total, next, chestReady }: MissionSummary): string {
  if (chestReady) return "Ouvre-le pour gagner un booster";
  if (total === 0) return "Découvre celles d’aujourd’hui";
  return next ?? "Tout est fait, reviens demain";
}

function NextSession({ session }: { session: HomeSession }) {
  const { state, proposals, decidedGame } = session;
  const games = proposals.length;
  const subject = state === "scheduled" ? (decidedGame ? "Soirée prévue" : "Jeu à choisir")
    : games === 0 ? "Aucun jeu proposé"
    : state === "closed" ? "Vote terminé" : `${games} ${plural(games, "jeu", "jeux")} au vote`;
  const href = `/sessions/${session.id}`;
  return (
    <>
      <Link href={href} className="v6-session">
        <time className="gn-date"><b>{session.hour}</b>h {session.minute}</time>
        <span>
          <b>{session.name ?? subject}</b>
          <small>{session.name && `${subject} · `}Organisée par {session.organizer} · {session.participants} {plural(session.participants, "participant")}</small>
        </span>
        <span className="v6-go" aria-hidden="true">→</span>
      </Link>
      {state === "scheduled"
        ? decidedGame && <div className="v6-votes"><div className="v6-vote-closed"><Cover name={decidedGame.name} src={decidedGame.cover} /><span className="v6-vote-text"><b>{decidedGame.name}</b><small className="v6-muted">Jeu choisi</small></span></div></div>
        : games > 0 ? <V6Votes proposals={proposals} open={state === "open"} />
        : <ButtonLink href={href} variant="primary">{state === "open" ? "Proposer un jeu" : "Voir la soirée"}</ButtonLink>}
    </>
  );
}

function Friends({ friends, viewerId, iAmAvailable }: { friends: HomeFriend[]; viewerId: string; iAmAvailable: boolean }) {
  // Le membre d'abord, puis l'ordre de la page « Qui joue ce soir ? ».
  const sorted = [...friends].sort((a, b) => Number(b.id === viewerId) - Number(a.id === viewerId));
  const shown = sorted.length > FRIENDS_SHOWN ? sorted.slice(0, FRIENDS_SHOWN - 1) : sorted;
  const hidden = sorted.length - shown.length;
  return (
    <>
      {friends.length === 0 && <p className="v6-muted">Personne ne s’est encore déclaré dispo ce soir.</p>}
      <ul className="v6-friends">
        {shown.map((f) => <li key={f.id}><Link href={f.id === viewerId ? "/profil" : `/potes/${f.id}`} prefetch={false} aria-label={f.since ? `${f.name}, ${f.since}` : f.name}><FriendPhoto friend={f} /><b>{f.name}</b>{f.since && <small>{f.since}</small>}</Link></li>)}
        {hidden > 0 && <li><Link href="/ce-soir" prefetch={false} aria-label={`Voir les ${hidden} autres joueurs`}><span className="v6-plus v6-plus-more">+{hidden}</span><b>Voir tous</b></Link></li>}
        {!friends.some((f) => f.id === viewerId) && <li><Link href="/ce-soir" prefetch={false}><span className="v6-plus" aria-hidden="true">+</span><b>Moi aussi</b><small>choisis un jeu</small></Link></li>}
      </ul>
      {iAmAvailable && <Link className="v6-link" href="/ce-soir" prefetch={false}>Modifier ou retirer ma dispo</Link>}
    </>
  );
}

function FriendPhoto({ friend: { name, avatar, color } }: { friend: HomeFriend }) {
  return <V6Photo src={avatar} size={54} fallback={<Avatar src={null} alt={name} size={54} ringColor={color} />}><Avatar src={avatar} alt={name} size={54} ringColor={color} /></V6Photo>;
}

/** Même photo que `AuraPortrait` (96 px), figée sur demande et remplacée par les initiales si elle échoue. */
function ProfilePhoto({ name, src }: { name: string; src: string | null }) {
  return (
    <V6Photo src={src} size={96} fallback={<span className="aura-portrait-photo" style={{ fontSize: 29 }}>{initialsOf(name)}</span>}>
      {src && <Image src={src} alt="" width={96} height={96} className="aura-portrait-photo" />}
    </V6Photo>
  );
}

export function Panel({ title, aside, children, className = "" }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`gn-card v6-card ${className}`}><header className="v6-head"><h2>{title}</h2>{aside}</header>{children}</section>;
}

export function Ring({ value, children }: { value: number; children: ReactNode }) {
  return <span className="v6-ring" style={{ "--v": `${Math.round(value * 100)}%` } as React.CSSProperties}><span>{children}</span></span>;
}
