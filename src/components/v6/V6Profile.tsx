"use client";

import "./v6-profil.css";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useSwipeTabs } from "@/components/SwipeTabs";
import { AuraPortrait } from "@/components/auras/AuraPortrait";
import { IdentityBanner } from "@/components/app/IdentityBanner";
import { TcgCard } from "@/components/cartes/TcgCard";
import { CardShowcase } from "@/components/cartes/CardShowcase";
import { BannerFx, ProfileCosmeticsRoot, StyledName } from "@/components/ProfileCosmetics";
import { ButtonLink } from "@/components/ui/Button";
import { auraColor } from "@/lib/auras";
import type { Identity } from "@/lib/identity";
import { plural } from "@/lib/plural";
import type { ProfileNight, ProfileReward } from "@/lib/profile-v6-rules";
import type { CardView } from "@/lib/tcg/card-view";
import { RANKS, rankForLevel, rankProgress } from "@/lib/xp";
import { GradeBadge, type GradeName } from "./GradeBadge";
import { Panel, Ring } from "./V6Home";
import { V6PortraitPhoto } from "./V6Photo";
import { GameCover } from "./V6ProfileMedia";

export interface V6ProfileProps {
  identity: Identity;
  xpLifetime: number;
  /** Cartes choisies ; `null` quand les usages des cartes sont fermés : le panneau disparaît. */
  showcase: CardView[] | null;
  /** Carte d'avatar choisie à l'atelier ; `null` = avatar Discord. */
  avatarCard?: CardView | null;
  stats: { label: string; value: string }[];
  /** Nombre de soirées par jeu : l'app ne connaît pas les heures par joueur et par jeu. */
  topGames: { id: string; name: string; cover: string | null; nights: number }[];
  rewards: ProfileReward[];
  history: ProfileNight[];
  /** Suite de l'aperçu, absente de la maquette : tout ce que montre le profil actuel. */
  overview: ReactNode;
  /** Suite des récompenses : superlatifs et page des badges. Ignorée avec la salle des trophées, qui les montre déjà. */
  awards: ReactNode;
  /** Statut du moment et salle des trophées (V05) ; absents quand la fonction est éteinte. */
  highlights?: { status: ReactNode; editor: ReactNode; trophies: ReactNode };
}
const TABS = ["Aperçu", "Vitrine", "Récompenses", "Historique"] as const;
const number = new Intl.NumberFormat("fr-FR");

export function V6Profile({ identity, xpLifetime, showcase, avatarCard, stats, topGames, rewards, history, overview, awards, highlights }: V6ProfileProps) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Aperçu");
  const tabIndex = TABS.indexOf(tab);
  useSwipeTabs({
    priority: 2,
    onPrevious: tabIndex > 0 ? () => setTab(TABS[tabIndex - 1]) : undefined,
    onNext: tabIndex >= 0 && tabIndex < TABS.length - 1 ? () => setTab(TABS[tabIndex + 1]) : undefined,
  });
  const { presentation, name, avatar, title, color, level, xp, bannerUrl, stillBannerUrl } = identity;
  const frame = presentation?.frameFx?.id;
  const legacyFrame = frame && !auraColor(frame) ? frame : null;
  const rank = rankForLevel(level);
  const { next, remaining, fraction } = rankProgress(xpLifetime);
  const unlocked = rewards.filter((r) => r.unlocked).length;
  // Avec la salle des trophées, les badges obtenus y sont déjà : il ne reste à lister que ceux qu’on peut encore gagner.
  const listed = highlights ? rewards.filter((r) => r.open && !r.unlocked) : rewards;
  return (
    <div className="v6-page">
      <ProfileCosmeticsRoot view={presentation} className="v6-cover-card">
        <div className="v6-cover-back" aria-hidden="true">{!bannerUrl && presentation?.bannerFx && <BannerFx id={presentation.bannerFx.id} className="gn-identity-banner" />}<IdentityBanner url={bannerUrl} still={stillBannerUrl} /></div>
        <div className="gn-portrait v6-cover-portrait" style={color && !auraColor(frame) ? { "--accent": color } as React.CSSProperties : undefined}>
          {legacyFrame && <span aria-hidden="true" className={`pc-frame pc-${legacyFrame}`} />}
          <AuraPortrait src={avatar} photo={<V6PortraitPhoto src={avatar} name={name} size={118} />} name={name} size={118} auraId={frame} xpProgress={xp.fraction} reserveAura decorative />
        </div>
        <div className="v6-cover-id"><h1><StyledName name={name} view={presentation} /></h1><p>{title}</p>
          {highlights?.status}
          <div className="v6-xp"><span>Niveau {level}</span><i className="v6-bar"><i style={{ width: `${xp.fraction * 100}%` }} /></i><span>{number.format(xp.needed - xp.earned)} XP avant le {level + 1}</span></div>
          <div className="v6-row"><ButtonLink href="/profil/boutique?vue=moi" variant="primary">Personnaliser</ButtonLink><ButtonLink href="/profil/parametres">Réglages</ButtonLink></div>
        </div>
        <div className="v6-cover-grade"><GradeBadge grade={rank.name as GradeName} size={168} /><b>{rank.name}</b></div>
      </ProfileCosmeticsRoot>

      <div className="v6-tabs" role="group" aria-label="Partie du profil">{TABS.map((t) => <button key={t} type="button" aria-pressed={t === tab} onClick={() => setTab(t)}>{t}</button>)}</div>

      {tab === "Vitrine" && <Panel title="Personnalise ta vitrine">
        <ProfileCosmeticsRoot view={presentation} className="v6-display">
          <Link className="v6-display-banner" href="/profil/parametres#banniere">
            <div className="v6-cover-back" aria-hidden="true"><IdentityBanner url={bannerUrl} still={stillBannerUrl} /></div>
            <span>Modifier la bannière</span>
          </Link>
          <div className="v6-display-body">
            <Link href="/profil/boutique?vue=auras" aria-label="Photo et contour : choisir une aura">
              <AuraPortrait src={avatar} name={name} size={80} auraId={frame} xpProgress={xp.fraction} reserveAura decorative />
              Photo et aura
            </Link>
            <div>
              <Link href="/profil/boutique?vue=pseudos" aria-label="Couleur du pseudo"><StyledName name={name} view={presentation} /></Link>
              <Link href="/profil/boutique?vue=titres">Titre · {title || "Choisir un titre"}</Link>
              <Link href="/profil/boutique?vue=polices">Police du pseudo</Link>
              <Link href="/profil/boutique?vue=effets">Effets du profil</Link>
            </div>
          </div>
        </ProfileCosmeticsRoot>
      </Panel>}

      {tab === "Aperçu" && <>
        {highlights?.editor}
        <Panel title="Mes grades GameNight" aside={<span className="gn-pill">{next ? `${number.format(remaining ?? 0)} XP avant ${next.name}` : "Grade maximum"}</span>}>
          <ol className="v6-ladder" style={{ "--v": `${Math.min(100, ((RANKS.indexOf(rank) + fraction) / (RANKS.length - 1)) * 100)}%` } as React.CSSProperties}>
            {RANKS.map((r) => <li key={r.name} aria-current={r === rank ? "step" : undefined} data-reached={level >= r.minLevel}><GradeBadge grade={r.name as GradeName} size={104} locked={level < r.minLevel} /><b>{r.name}</b><small>Niveau {r.minLevel}</small>{level < r.minLevel && <span className="sr-only">, verrouillé</span>}</li>)}
          </ol>
        </Panel>
        <div className={showcase ? "v6-duo" : "v6-stack"}>
          {showcase && <Panel title="Ma vitrine" aside={<Link className="v6-link" href="/cartes/atelier?outil=vitrine">Modifier</Link>}>
            {avatarCard ? <CardShowcase cards={{ avatar: avatarCard, showcase }} /> : showcase.length ? <ul className="v6-showcase">{showcase.map((c) => <li key={c.cardId}><TcgCard card={c} size="fill" /></li>)}</ul> : <p className="v6-empty">Choisis jusqu’à trois cartes à montrer.</p>}
          </Panel>}
          <Panel title="Mes jeux">
            {topGames.length ? <ul className="v6-games">{topGames.map((g) => <li key={g.id}><GameCover name={g.name} src={g.cover} /><span><b>{g.name}</b><i className="v6-bar"><i style={{ width: `${(g.nights / topGames[0].nights) * 100}%` }} /></i></span><small>{g.nights} {plural(g.nights, "soirée")}</small></li>)}</ul> : <p className="v6-empty">Tes jeux apparaîtront après ta première soirée.</p>}
            <dl className="v6-stats">{stats.map((s) => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>
          </Panel>
        </div>
        {overview}
      </>}
      {tab === "Récompenses" && <>
        {highlights?.trophies}
        <Panel title={highlights ? "Badges à gagner" : "Récompenses"} aside={<span className="gn-pill">{highlights ? `${listed.length} à gagner` : `${unlocked} sur ${rewards.length}`}</span>}>
          {listed.length ? <ul className="v6-rewards">{listed.map((r) => <li key={r.id} data-done={r.unlocked}><RewardRing reward={r} /><span><b>{r.name}</b><small>{r.how}</small></span></li>)}</ul> : <p className="v6-empty">{highlights && unlocked > 0 ? "Tu as gagné tous les badges ouverts." : "Aucun badge à gagner pour l’instant."}</p>}
        </Panel>
        {/* Les récompenses de soirée sont déjà dans la salle des trophées : une seule fois. */}
        {!highlights && awards}
      </>}
      {tab === "Historique" && <Panel title="Dernières soirées">
        {history.length ? <ul className="v6-history">{history.map((h) => <li key={h.id}><GameCover name={h.game} src={h.cover} /><span><b>{h.href ? <Link className="gn-touch-target relative" href={h.href}>{h.game}</Link> : h.game}</b><small>{h.when}{h.players !== null && ` · ${h.players} ${plural(h.players, "joueur")}`}</small></span>{h.xp !== null && <b className="v6-gain">{h.xp > 0 && "+"}{number.format(h.xp)} XP</b>}</li>)}</ul> : <p className="v6-empty">Aucune soirée terminée pour l’instant.</p>}
        <p className="v6-row"><Link className="v6-link" href="/profil/historique">Tout l’historique</Link></p>
      </Panel>}
    </div>
  );
}

function RewardRing({ reward: { unlocked, progress } }: { reward: ProfileReward }) {
  if (unlocked) return <Ring value={1}><span aria-hidden="true">✓</span><span className="sr-only">Obtenu</span></Ring>;
  if (!progress) return <Ring value={0}><span aria-hidden="true">–</span><span className="sr-only">Pas encore obtenu</span></Ring>;
  const label = `${progress.done}/${progress.total}`;
  return <Ring value={progress.done / progress.total}><span className={label.length > 5 ? "v6-profil-long" : undefined}>{label}</span></Ring>;
}
