import type { ReactNode } from "react";
import Link from "next/link";
import { TowerHero } from "@/components/app/TowerHero";
import { IdentityCard } from "@/components/app/IdentityCard";
import { BoosterPackArt } from "@/components/cartes/TowerArt";
import { Avatar } from "@/components/ui/Avatar";
import { Button, ButtonLink } from "@/components/ui/Button";
import type { Identity } from "@/lib/identity";
import { plural } from "@/lib/plural";

export interface HomeProposal { id: string; game: string; cover: string | null; votes: number }
export interface HomeFriend { id: string; name: string; avatar: string | null; color: string; since: string }
export interface V6HomeProps {
  identity: Identity;
  session: { id: string; when: string; hour: string; organizer: string; participants: number; proposals: HomeProposal[]; myVote: string } | null;
  friends: HomeFriend[];
  iAmAvailable: boolean;
  boosters: number;
  missions: { done: number; total: number; next: string; chestReady: boolean };
  news: { title: string; text: string; href: string }[];
  onAvailable: () => void;
  onVote: (proposalId: string) => void;
}

/** Accueil V6 : bannière, prochaine soirée, joueurs dispos, puis le reste. Deux colonnes de même hauteur, jamais de trou. */
export function V6Home({ identity, session, friends, iAmAvailable, boosters, missions, news, onAvailable, onVote }: V6HomeProps) {
  const count = friends.length;
  const best = Math.max(1, ...(session?.proposals.map((p) => p.votes) ?? []));
  return (
    <div className="v6-page">
      <TowerHero kicker="The Tower / Ce soir" title="On joue à quoi ?">
        <p>{count === 0 ? "Personne n’est encore dispo ce soir. Lance le mouvement !" : `${count} ${plural(count, "joueur est dispo", "joueurs sont dispos")} ce soir.`}</p>
        <div className="v6-row">
          <ButtonLink href="/jouer-maintenant" variant="primary">Jouer maintenant</ButtonLink>
          <Button type="button" aria-pressed={iAmAvailable} onClick={onAvailable}>{iAmAvailable ? "✓ Tu es dispo" : "Je suis dispo"}</Button>
        </div>
      </TowerHero>

      <div className="v6-home">
        <div className="v6-stack">
          <Panel title="Prochaine soirée" aside={session && <span className="gn-pill">{session.when}</span>}>
            {session ? <>
              <p className="v6-session"><time className="gn-date"><b>{session.hour}</b>h 00</time><span><b>{session.proposals.length} jeux au vote</b><small>Organisée par {session.organizer} · {session.participants} {plural(session.participants, "participant")}</small></span></p>
              <ul className="v6-votes">
                {session.proposals.map((p) => (
                  <li key={p.id}>
                    <button type="button" aria-pressed={session.myVote === p.id} onClick={() => onVote(p.id)}>
                      <Cover name={p.game} src={p.cover} />
                      <span className="v6-vote-text"><b>{p.game}</b><i><i style={{ width: `${(p.votes / best) * 100}%` }} /></i></span>
                      <span className="v6-vote-count">{p.votes} <small>{plural(p.votes, "voix", "voix")}</small></span>
                    </button>
                  </li>
                ))}
              </ul>
            </> : <><p className="v6-muted">Aucune soirée prévue.</p><ButtonLink href="/sessions" variant="primary">Préparer une soirée</ButtonLink></>}
          </Panel>
          <Panel title="Dispo ce soir" aside={<span className="gn-pill">{count} {plural(count, "joueur")}</span>}>
            <ul className="v6-friends">
              {friends.map((f) => <li key={f.id}><Link href={`/potes/${f.id}`}><Avatar src={f.avatar} alt={f.name} size={54} ringColor={f.color} /><b>{f.name}</b><small>{f.since}</small></Link></li>)}
              {!iAmAvailable && <li><button type="button" onClick={onAvailable}><span className="v6-plus" aria-hidden="true">+</span><b>Moi aussi</b><small>1 clic</small></button></li>}
            </ul>
          </Panel>
        </div>
        <div className="v6-stack">
          <section aria-label="Mon profil" className="gn-card v6-card v6-me"><IdentityCard identity={identity}><Link className="v6-me-link" href="/profil">Voir mon profil</Link></IdentityCard></section>
          <Link href="/cartes" className="gn-card v6-card v6-booster">
            <BoosterPackArt className="v6-booster-art" />
            <span><b>{boosters} {plural(boosters, "booster")} à ouvrir</b><small>5 cartes par booster</small></span>
            <span className="v6-go" aria-hidden="true">→</span>
          </Link>
          <Link href="/missions" className="gn-card v6-card v6-mission">
            <Ring value={missions.done / missions.total}>{missions.done}/{missions.total}</Ring>
            <span><b>{missions.chestReady ? "Un coffre t’attend" : "Missions du jour"}</b><small>{missions.next}</small></span>
            <span className="v6-go" aria-hidden="true">→</span>
          </Link>
        </div>
      </div>

      <Panel title="Du nouveau dans la Tour">
        <ul className="v6-news">{news.map((n) => <li key={n.title}><Link href={n.href}><b>{n.title}</b><small>{n.text}</small></Link></li>)}</ul>
      </Panel>
    </div>
  );
}

export function Panel({ title, aside, children, className = "" }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`gn-card v6-card ${className}`}><header className="v6-head"><h2>{title}</h2>{aside}</header>{children}</section>;
}

/** Jaquette officielle ; sans image, une vignette aux initiales. */
export function Cover({ name, src }: { name: string; src: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element -- jaquette Steam, hôte externe déjà autorisé ailleurs.
  if (src) return <img className="v6-cover" src={src} alt="" />;
  const hue = [...name].reduce((sum, c) => sum + c.charCodeAt(0) * 7, 0) % 360;
  return <span className="v6-cover" aria-hidden="true" style={{ background: `linear-gradient(145deg, hsl(${hue} 60% 46%), hsl(${(hue + 50) % 360} 65% 20%))` }}>{name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>;
}

export function Ring({ value, children }: { value: number; children: ReactNode }) {
  return <span className="v6-ring" style={{ "--v": `${Math.round(value * 100)}%` } as React.CSSProperties}><span>{children}</span></span>;
}
