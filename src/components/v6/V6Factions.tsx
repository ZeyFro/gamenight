import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import "./v6-factions.css";
import { TeamBadge } from "@/app/equipes/TeamBadge";
import { Avatar } from "@/components/ui/Avatar";
import {
  FACTION_COUNTING_POINTS, FACTION_DAILY_CAP, FACTION_MIN_COUNTING_MEMBERS, FACTION_POINTS, FACTION_TENURE_DAYS, FACTION_TIERS, FACTION_WINNER_TITLE,
  factionScore, factionTier, ropePosition, winningFactions, type FactionSource, type FactionStanding,
} from "@/lib/faction-war/rules";
import type { CampMember, FactionLast, FactionWarScreen } from "@/lib/faction-war/service";
import { plural } from "@/lib/plural";
import { safeTeamColor } from "@/lib/team-identity";

const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const score = (row: FactionStanding) => number.format(factionScore(row));
const day = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const points = (count: number) => `${number.format(count)} ${plural(count, "point")}`;
const place = (rank: number, first = "1re") => (rank === 1 ? first : `${rank}e`);

const SOURCES: Record<FactionSource, string> = {
  dailyMission: "Mission du jour terminée",
  weeklyMission: "Mission de la semaine terminée",
  validatedSession: "Soirée validée",
  floor: "Étage gagné dans la Tour",
  steamHour: "Heure de jeu Steam comptée",
};

/** Guerre des factions V6 : la corde, ma part, mon camp, puis la dernière guerre. */
export function V6Factions({ screen }: { screen: FactionWarScreen }) {
  const { war, family, last } = screen;
  return (
    <div className="v6-page v6-factions">
      <header className="v6-title">
        <div>
          <h1>Guerre des factions</h1>
          <p>{war ? `${war.name} · ${war.daysLeft > 1 ? `encore ${war.daysLeft} jours` : "dernier jour"}` : "Les familles s’affrontent, un mois à la fois."}</p>
        </div>
      </header>
      {!screen.teamsOpen ? <Notice>Les familles ne sont pas ouvertes sur ce serveur.</Notice> : <>
        {war && <Battle standings={war.standings} mine={family?.teamId} />}
        {!war && !screen.closing && <Notice>{last ? "La prochaine guerre va bientôt commencer." : "La première guerre n’a pas encore commencé."} Tes points compteront dès son ouverture.</Notice>}
        {screen.closing && <Notice>La guerre précédente est terminée. Son résultat arrive bientôt.</Notice>}
        {!family && <Notice action={<Link href="/equipes" className="v6-link">Voir les familles</Link>}>Tu n’as pas de famille. Rejoins-en une : à partir de là, ce que tu fais lui rapporte des points.</Notice>}
        {war && (
          <div className="v6-faction-cols">
            <Mine screen={screen} />
            <div className="v6-stack">
              {screen.camp.length > 0 && <Camp members={screen.camp} name={family!.name} />}
              <Sources sources={screen.sources} />
            </div>
          </div>
        )}
        {last && <Last last={last} />}
      </>}
    </div>
  );
}

function Notice({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <section className="gn-card v6-card v6-empty"><p>{children}</p>{action}</section>;
}

/** Tir à la corde entre les deux premières familles, puis les autres. */
function Battle({ standings, mine }: { standings: FactionStanding[]; mine?: string }) {
  const [left, right, ...rest] = standings.filter(({ rank }) => rank !== null);
  const waiting = standings.filter(({ rank }) => rank === null);
  const others = left && !right ? [] : rest;
  return (
    <section className="gn-card v6-card" aria-label="La corde">
      {left && right ? <Rope left={left} right={right} mine={mine} /> : (
        <p className="v6-empty">
          {left ? <>En lice : <b>{left.name}</b>. Il manque un adversaire.</> : "Aucune famille n’est encore en lice."}{" "}
          Il faut {FACTION_MIN_COUNTING_MEMBERS} membres à {FACTION_COUNTING_POINTS} points pour entrer dans la guerre.
        </p>
      )}
      {others.length > 0 && <ol className="v6-faction-list" aria-label="Autres familles classées">
        {others.map((row) => <li key={row.teamId} data-mine={row.teamId === mine || undefined}><span>{place(row.rank!)}</span><b><TeamBadge {...row} />{row.name}</b><em>{score(row)}</em></li>)}
      </ol>}
      {waiting.length > 0 && <p className="v6-hint v6-faction-waiting">Pas encore en lice : {waiting.map(({ name }) => name).join(", ")}.</p>}
      <p className="v6-hint">Score = moyenne des points de chaque membre qui compte. Être plus nombreux ne suffit pas.</p>
    </section>
  );
}

function Rope({ left, right, mine }: { left: FactionStanding; right: FactionStanding; mine?: string }) {
  const tied = left.rank === right.rank;
  const knot = ropePosition(factionScore(left), factionScore(right));
  const style = {
    "--knot": `${knot}%`, "--pull": `${50 - knot}%`, "--left": safeTeamColor(left.color) ?? "var(--gn-brand)",
    "--right": safeTeamColor(right.color) ?? "var(--accent)",
  } as CSSProperties;
  return (
    <div className="v6-rope" style={style}>
      {[left, right].map((row) => (
        <div key={row.teamId} className="v6-rope-side">
          <h2><TeamBadge color={null} emblem={row.emblem} />{row.name}</h2>
          <b>{score(row)}</b>
          <small>{row.members} {plural(row.members, "membre qui compte", "membres qui comptent")}{row.teamId === mine ? " · ta famille" : ""}</small>
        </div>
      ))}
      <div className="v6-rope-line" role="img" aria-label={tied ? `Égalité entre ${left.name} et ${right.name}.` : `En tête : ${left.name}, ${score(left)} contre ${score(right)} pour ${right.name}.`}><span /><i /></div>
      <p>{tied ? "Égalité parfaite" : `En tête : ${left.name}`}</p>
    </div>
  );
}

function Mine({ screen: { me, family, war } }: { screen: FactionWarScreen }) {
  const tier = factionTier(me.points);
  const next = FACTION_TIERS[tier];
  return (
    <section className="gn-card v6-card v6-faction-mine" aria-label="Ma contribution">
      <div className="v6-head"><h2>Ma contribution</h2>{me.rank !== null && family && <span className="gn-pill">{place(me.rank, "1er")} de mon camp</span>}</div>
      <p className="v6-faction-today"><b>{me.today}</b> / {FACTION_DAILY_CAP} points aujourd’hui</p>
      <span className="v6-bar" role="progressbar" aria-label="Points du jour" aria-valuemin={0} aria-valuemax={FACTION_DAILY_CAP} aria-valuenow={me.today}><i style={{ width: `${(100 * me.today) / FACTION_DAILY_CAP}%` }} /></span>
      <p className="v6-muted">
        {me.today >= FACTION_DAILY_CAP ? "Maximum du jour atteint, reprise à minuit. " : ""}
        {points(me.points)} depuis le début{me.campPoints !== me.points && family && !me.countsAt ? `, dont ${number.format(me.campPoints)} pour ${family.name}` : ""}.
      </p>
      {me.countsAt && family && <p className="v6-muted">
        {me.countsAt < war!.endAt
          ? `Tes points entreront dans le score de ${family.name} le ${day.format(me.countsAt)}, après ${FACTION_TENURE_DAYS} jours dans la famille.`
          : `Tu es dans ${family.name} depuis moins de ${FACTION_TENURE_DAYS} jours : tes points n’entreront pas dans son score ce mois-ci. Tu gardes tes paliers.`}
      </p>}
      <ol className="v6-faction-tiers">
        {FACTION_TIERS.map((row, index) => (
          <li key={row.title} data-done={index < tier || undefined}><b>{row.title}</b><small>{row.points} points</small><span>{index < tier ? "Atteint" : index === tier ? "Prochain" : "À venir"}</span></li>
        ))}
      </ol>
      <p className="v6-hint">{next ? `Encore ${points(next.points - me.points)} pour « ${next.title} ». ` : "Tu as atteint tous les paliers. "}
        {tier === 0 ? "C’est aussi à partir de là que tu entres dans la moyenne." : "Titres honorifiques, notés à la fin du mois."}</p>
    </section>
  );
}

function Camp({ members, name }: { members: CampMember[]; name: string }) {
  return (
    <section className="gn-card v6-card">
      <div className="v6-head"><h2>Mon camp · {name}</h2></div>
      <ol className="v6-faction-list">
        {members.map((row) => <li key={row.userId} data-mine={row.isMe || undefined}><span>{place(row.rank, "1er")}</span><Avatar src={row.avatar} alt={row.name} size={32} /><b>{row.name}{row.isMe ? " (toi)" : ""}</b><em>{points(row.points)}</em></li>)}
      </ol>
    </section>
  );
}

function Sources({ sources }: { sources: FactionSource[] }) {
  return (
    <section className="gn-card v6-card">
      <div className="v6-head"><h2>Gagner des points</h2></div>
      <ul className="v6-faction-list">{sources.map((source) => <li key={source}><b>{SOURCES[source]}</b><em>+{FACTION_POINTS[source]}</em></li>)}</ul>
      <p className="v6-hint">Une absence ne retire rien. Un membre compte pour sa famille après {FACTION_TENURE_DAYS} jours dedans. S’il en change, ses points restent à celle où il les a gagnés.</p>
    </section>
  );
}

function Last({ last: { name, standings, reward } }: { last: FactionLast }) {
  const winners = winningFactions(standings);
  const names = standings.filter(({ teamId }) => winners.includes(teamId)).map((row) => row.name);
  return (
    <section className="gn-card v6-card">
      <div className="v6-head"><h2>{name} · terminée</h2></div>
      <p>{names.length === 0 ? "Pas de vainqueur : il fallait au moins deux familles en lice." : names.length === 1 ? <>Famille gagnante : <b>{names[0]}</b>.</> : <>Victoire partagée : <b>{names.join(", ")}</b>.</>}</p>
      {names.length > 0 && <ol className="v6-faction-list">
        {standings.filter(({ rank }) => rank !== null).map((row) => <li key={row.teamId}><span>{place(row.rank!)}</span><b><TeamBadge {...row} />{row.name}</b><em>{score(row)}</em></li>)}
      </ol>}
      {reward && <p className="v6-row">{reward.won && <span className="gn-pill">{FACTION_WINNER_TITLE}</span>}<span className="gn-pill">{FACTION_TIERS[reward.tier - 1].title}</span><span className="v6-muted">{points(reward.points)}</span></p>}
    </section>
  );
}
