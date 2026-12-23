"use client";

import Link from "next/link";
import { useState } from "react";
import { AuraPortrait } from "@/components/auras/AuraPortrait";
import { IdentityBanner } from "@/components/app/IdentityBanner";
import { TcgCard } from "@/components/cartes/TcgCard";
import { ProfileCosmeticsRoot, StyledName } from "@/components/ProfileCosmetics";
import { ButtonLink } from "@/components/ui/Button";
import type { Identity } from "@/lib/identity";
import type { CardView } from "@/lib/tcg/card-view";
import { RANKS, rankForLevel, rankProgress } from "@/lib/xp";
import { GradeBadge, type GradeName } from "./GradeBadge";
import { Cover, Panel, Ring } from "./V6Home";

export interface V6ProfileProps {
  identity: Identity;
  xpLifetime: number;
  showcase: CardView[];
  stats: { label: string; value: string }[];
  topGames: { name: string; cover: string | null; hours: number }[];
  rewards: { name: string; how: string; done: number; total: number }[];
  history: { game: string; cover: string | null; when: string; players: number; xp: number }[];
}
const TABS = ["Aperçu", "Récompenses", "Historique"] as const;
const number = new Intl.NumberFormat("fr-FR");

export function V6Profile({ identity, xpLifetime, showcase, stats, topGames, rewards, history }: V6ProfileProps) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Aperçu");
  const { presentation, name, avatar, title, level, xp, bannerUrl } = identity;
  const rank = rankForLevel(level);
  const { next, remaining, fraction } = rankProgress(xpLifetime);
  return (
    <div className="v6-page">
      <ProfileCosmeticsRoot view={presentation} className="v6-cover-card">
        <div className="v6-cover-back" aria-hidden="true"><IdentityBanner url={bannerUrl} /></div>
        <AuraPortrait src={avatar} name={name} size={118} auraId={presentation?.frameFx?.id} xpProgress={xp.fraction} reserveAura decorative className="v6-cover-portrait" />
        <div className="v6-cover-id"><h1><StyledName name={name} view={presentation} /></h1><p>{title}</p>
          <div className="v6-xp"><span>Niveau {level}</span><i className="v6-bar"><i style={{ width: `${xp.fraction * 100}%` }} /></i><span>{number.format(xp.needed - xp.earned)} XP avant le {level + 1}</span></div>
          <div className="v6-row"><ButtonLink href="/profil/boutique" variant="primary">Personnaliser</ButtonLink><ButtonLink href="/profil/parametres">Réglages</ButtonLink></div>
        </div>
        <div className="v6-cover-grade"><GradeBadge grade={rank.name as GradeName} size={168} /><b>{rank.name}</b></div>
      </ProfileCosmeticsRoot>

      <div className="v6-tabs" role="group" aria-label="Partie du profil">{TABS.map((t) => <button key={t} type="button" aria-pressed={t === tab} onClick={() => setTab(t)}>{t}</button>)}</div>

      {tab === "Aperçu" && <>
        <Panel title="Ta montée dans la Tour" aside={next && <span className="gn-pill">{number.format(remaining ?? 0)} XP avant {next.name}</span>}>
          <ol className="v6-ladder" style={{ "--v": `${((RANKS.indexOf(rank) + fraction) / (RANKS.length - 1)) * 100}%` } as React.CSSProperties}>
            {RANKS.map((r) => <li key={r.name} aria-current={r === rank ? "step" : undefined} data-reached={level >= r.minLevel}><GradeBadge grade={r.name as GradeName} size={104} locked={level < r.minLevel} /><b>{r.name}</b><small>Niveau {r.minLevel}</small></li>)}
          </ol>
        </Panel>
        <div className="v6-duo">
          <Panel title="Ma vitrine" aside={<Link className="v6-link" href="/cartes/atelier">Modifier</Link>}>
            {showcase.length ? <ul className="v6-showcase">{showcase.map((c) => <li key={c.cardId}><TcgCard card={c} size="fill" /></li>)}</ul> : <p className="v6-empty">Choisis jusqu’à trois cartes à montrer.</p>}
          </Panel>
          <Panel title="Mes jeux">
            <ul className="v6-games">{topGames.map((g) => <li key={g.name}><Cover name={g.name} src={g.cover} /><span><b>{g.name}</b><i className="v6-bar"><i style={{ width: `${(g.hours / topGames[0].hours) * 100}%` }} /></i></span><small>{g.hours} h</small></li>)}</ul>
            <dl className="v6-stats">{stats.map((s) => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>
          </Panel>
        </div>
      </>}
      {tab === "Récompenses" && <Panel title="Récompenses" aside={<span className="gn-pill">{rewards.filter((r) => r.done >= r.total).length} sur {rewards.length}</span>}>
        <ul className="v6-rewards">{rewards.map((r) => <li key={r.name} data-done={r.done >= r.total}><Ring value={Math.min(1, r.done / r.total)}>{r.done >= r.total ? "✓" : `${r.done}/${r.total}`}</Ring><span><b>{r.name}</b><small>{r.how}</small></span></li>)}</ul>
      </Panel>}
      {tab === "Historique" && <Panel title="Dernières soirées"><ul className="v6-history">{history.map((h) => <li key={h.when + h.game}><Cover name={h.game} src={h.cover} /><span><b>{h.game}</b><small>{h.when} · {h.players} joueurs</small></span><b className="v6-gain">+{h.xp} XP</b></li>)}</ul></Panel>}
    </div>
  );
}
