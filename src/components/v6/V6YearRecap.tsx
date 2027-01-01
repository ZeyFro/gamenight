import Link from "next/link";
import type { ReactNode } from "react";
import { TcgCard } from "@/components/cartes/TcgCard";
import { SwipeTabs } from "@/components/SwipeTabs";
import { Avatar } from "@/components/ui/Avatar";
import { ButtonLink } from "@/components/ui/Button";
import { counted, dayLabel, monthLabel, SERVER_MIN_NIGHTS, shareText, type RecapGame } from "@/lib/year-recap/rules";
import type { PlayerRecap, RecapBadge, RecapPlayer, ServerRecap, YearRecap } from "@/lib/year-recap/service";
import { GradeBadge, type GradeName } from "./GradeBadge";
import { V6RecapDeck, type RecapSlide } from "./V6RecapDeck";
import { Cover } from "./V6Cover";
import { V6Photo } from "./V6Photo";
import "./v6-bilan.css";

const nightsLabel = (count: number) => counted(count, "soirée");
const bandLabel = (from: number) => `${nightsLabel(from)} ou plus`;
const place = (value: number) => (value === 1 ? "1re" : `${value}e`);

export function V6YearRecap({ data }: { data: YearRecap }) {
  const { year, years, view, community } = data;
  const url = (target: number, tab: YearRecap["view"]) => `/bilan/${target}${tab === "serveur" ? "?vue=serveur" : ""}`;
  const mine = data.view === "moi";
  const title = mine ? `Ton année ${year}` : `L’année ${year} de ${community}`;
  const inProgress = year === years[0];
  const deck = data.recap === null ? null : data.view === "moi" ? playerDeck(data.recap, year, community, inProgress) : serverDeck(data.recap, year, community);
  return (
    <div className="v6-page">
      <header className="v6-title">
        <div><h1>{title}</h1><p>{inProgress ? "L’année n’est pas finie : ce bilan se complète à chaque soirée." : "Du 1er janvier au 31 décembre, à l’heure de Paris."}</p></div>
      </header>
      <div className="v6-bilan-choices">
        <nav aria-label="Quel bilan" data-swipe-tabs="bilan-vue" className="v6-tabs v6-bilan-tabs">
          <SwipeTabs bar="bilan-vue" hrefs={[url(year, "moi"), url(year, "serveur")]} activeIndex={mine ? 0 : 1} priority={2} />
          <Link href={url(year, "moi")} aria-current={mine ? "page" : undefined}>Moi</Link>
          <Link href={url(year, "serveur")} aria-current={mine ? undefined : "page"}>Le serveur</Link>
        </nav>
        {years.length > 1 && <nav aria-label="Année" className="v6-tabs v6-bilan-tabs">{years.map((value) => <Link key={value} href={url(value, view)} aria-current={value === year ? "page" : undefined}>{value}</Link>)}</nav>}
      </div>
      {data.view === "serveur" && data.recap?.viewerHidden && <p className="v6-muted">Ton profil est masqué : tu n’es compté ni ici, ni dans le bilan des autres. <Link className="v6-link" href="/profil/parametres">Mes réglages</Link></p>}
      {deck
        ? <V6RecapDeck key={`${view}-${year}`} title={title} slides={deck.slides} share={deck.share} />
        : <EmptyYear mine={mine} year={year} inProgress={inProgress} />}
      <details className="v6-bilan-method">
        <summary>Comment c’est compté ?</summary>
        <ul>
          <li>Seules les soirées terminées comptent. Une présence notée par l’organisateur l’emporte sur le vote.</li>
          <li>Au-delà de trois soirées en 24 heures, les suivantes ne comptent que si l’organisateur a noté ta présence.</li>
          <li>Les parties lancées avec « Jouer maintenant » ne sont pas comptées.</li>
          <li>Un tournoi gagné ne compte que s’il a rapporté de l’XP : au plus cinq par semaine, et il faut au moins trois participants membres du serveur depuis trois jours.</li>
          <li>Dans le bilan du serveur, un jeu, un joueur, un mois ou une tablée n’apparaît qu’à partir de {SERVER_MIN_NIGHTS} soirées, et par paliers (« 5 soirées ou plus »), sans classement à palier égal. Celles où tu n’étais pas ne sont ajoutées que s’il y en a au moins {SERVER_MIN_NIGHTS} : une soirée privée ne doit pas se deviner.</li>
          <li>Une ancienne soirée effacée par le nettoyage automatique ne reste comptée que si ses résultats avaient été saisis, et sans ses autres joueurs.</li>
          <li>Ton temps de jeu Steam n’apparaît pas : GameNight ne garde son détail qu’une trentaine de jours, trop peu pour une année.</li>
          <li>Un joueur qui a masqué son profil ou quitté le serveur n’apparaît ni dans le bilan des autres, ni dans celui du serveur.</li>
        </ul>
      </details>
    </div>
  );
}

/** Le même texte pour zéro, une ou deux soirées : il ne dit pas qu'il y en a eu une. */
const FEW_NIGHTS = `Les soirées du serveur s’affichent ici à partir de ${SERVER_MIN_NIGHTS} soirées terminées.`;

function EmptyYear({ mine, year, inProgress }: { mine: boolean; year: number; inProgress: boolean }) {
  return (
    <section className="gn-card v6-card v6-bilan-empty">
      <GradeBadge grade="Bronze" size={132} />
      <h2>{!mine ? "Pas encore assez de soirées" : inProgress ? "Ton année commence ici" : `Rien d’enregistré en ${year}`}</h2>
      <p>{!mine ? FEW_NIGHTS : inProgress
        ? "Après une première soirée terminée, tu retrouveras ici les jeux, les joueurs et les moments de l’année."
        : "Aucune soirée ni récompense à ton nom sur ce serveur cette année-là."}</p>
      {inProgress && <div className="v6-row"><ButtonLink href="/sessions" variant="primary">Voir les soirées</ButtonLink></div>}
    </section>
  );
}

interface Deck { slides: RecapSlide[]; share: string }

function playerDeck(recap: PlayerRecap, year: number, community: string, inProgress: boolean): Deck {
  const { games, companions, moments, tower, grade, badges, cards } = recap;
  const exploits = [
    recap.wins > 0 && counted(recap.wins, "victoire"),
    recap.tournamentsWon > 0 && counted(recap.tournamentsWon, "tournoi gagné", "tournois gagnés"),
    ...recap.superlatives.map((award) => `${award.icon} ${award.name}${award.count > 1 ? ` × ${award.count}` : ""}`),
    ...(tower?.awards ?? []).map((award) => `${place(award.place)} place de la Tour, ${award.season}`),
  ].filter((line): line is string => Boolean(line));
  const slides = [
    slide("soirees", "Tes soirées", recap.nights > 0
      ? <Big value={recap.nights} unit={recap.nights > 1 ? "soirées jouées" : "soirée jouée"}>avec {community}</Big>
      : <><Kicker>{community}</Kicker><h2>Une année sans soirée terminée</h2><p>Mais pas sans rien : la suite est juste après.</p></>),
    games.length > 0 && slide("jeux", games.length > 1 ? "Tes jeux" : "Ton jeu", <Games title={games.length > 1 ? "Tes jeux de l’année" : "Ton jeu de l’année"} games={games} />),
    companions.length > 0 && slide("potes", "Tes compagnons de jeu", <Players title={companions.length > 1 ? "Ils ont le plus joué avec toi" : "Vous avez joué ensemble"} players={companions} />),
    tower && tower.challenges > 0 && slide("tour", "La Tour", (
      <Big value={tower.floors} unit={tower.floors > 1 ? "étages gagnés" : "étage gagné"}>
        {counted(tower.challenges, "défi réussi", "défis réussis")} dans la Tour
        {tower.today && <small>Aujourd’hui : étage {tower.today.floors}, {tower.today.rank}</small>}
      </Big>
    )),
    grade && slide("grade", "Ton grade", <>
      <GradeBadge grade={grade.name as GradeName} size={170} />
      <Kicker>{inProgress ? "Ton grade aujourd’hui" : "Ton grade à la fin de l’année"}</Kicker>
      <h2>{grade.name}, niveau {grade.level}</h2>
      {grade.levelUps > 0 && <p>{counted(grade.levelUps, "montée")} de niveau dans l’année</p>}
    </>),
    badges.count > 0 && slide("badges", "Tes badges", <Badges title={counted(badges.count, "badge débloqué", "badges débloqués")} badges={badges.shown} more={badges.count - badges.shown.length} />),
    cards && (cards.boosters > 0 || cards.count > 0) && slide("cartes", "Tes cartes", <>
      <Kicker>{cards.boosters > 0 ? counted(cards.boosters, "booster ouvert", "boosters ouverts") : "Ta collection"}</Kicker>
      <h2>{cards.count > 0 ? counted(cards.count, "nouvelle carte", "nouvelles cartes") : "Que des doublons cette année"}</h2>
      {cards.best.length > 0 && <><ul className="v6-bilan-cards">{cards.best.map((card) => <li key={card.cardId}><TcgCard card={card} size="fill" /></li>)}</ul><p>{cards.best.length > 1 ? "Tes plus rares de l’année" : "Ta nouvelle carte"}</p></>}
    </>),
    (moments || exploits.length > 0) && slide("moments", "Tes moments forts", <><Kicker>À retenir</Kicker><h2>Tes moments forts</h2><Moments moments={moments} exploits={exploits} /></>),
  ].filter((value): value is RecapSlide => Boolean(value));
  return {
    slides,
    share: shareText(`Mon année ${year} sur GameNight`, [
      recap.nights > 0 && `${nightsLabel(recap.nights)} ${recap.nights > 1 ? "jouées" : "jouée"}`,
      games.length > 0 && `Mon jeu de l’année : ${games[0].name}`,
      tower && tower.challenges > 0 && `${counted(tower.challenges, "défi réussi", "défis réussis")} et ${counted(tower.floors, "étage gagné", "étages gagnés")} dans la Tour`,
      grade && `Grade ${grade.name}, niveau ${grade.level}`,
      badges.count > 0 && counted(badges.count, "badge débloqué", "badges débloqués"),
      cards && cards.count > 0 && counted(cards.count, "nouvelle carte", "nouvelles cartes"),
      recap.wins > 0 && counted(recap.wins, "victoire"),
    ]),
  };
}

function serverDeck(recap: ServerRecap, year: number, community: string): Deck {
  const { games, regulars, moments, tower, badges, trophies, boosters } = recap;
  const totals = [badges > 0 && counted(badges, "badge débloqué", "badges débloqués"), boosters !== null && boosters > 0 && counted(boosters, "booster ouvert", "boosters ouverts")]
    .filter((line): line is string => Boolean(line));
  const slides = [
    slide("soirees", "Les soirées", recap.nights > 0
      ? <Big value={recap.nights} unit="soirées ou plus">jouées sur {community}</Big>
      : <><Kicker>{community}</Kicker><h2>Pas encore assez de soirées</h2><p>{FEW_NIGHTS}</p></>),
    games.length > 0 && slide("jeux", "Les jeux", <Games title={games.length > 1 ? "Les jeux de l’année" : "Le jeu de l’année"} games={games} bands />),
    regulars.length > 0 && slide("potes", "Les habitués", <Players title={regulars.length > 1 ? "Des habitués" : "Toujours là"} players={regulars} bands />),
    tower && (tower.challenges > 0 || tower.champions.length > 0) && slide("tour", "La Tour", <>
      <Big value={tower.floors} unit={tower.floors > 1 ? "étages gagnés" : "étage gagné"}>grâce à {counted(tower.challenges, "défi réussi", "défis réussis")}</Big>
      {tower.champions.length > 0 && <dl className="v6-bilan-list">{tower.champions.map(({ season, names }) => <div key={season}><dt>{season}</dt><dd>{names.join(", ")}</dd></div>)}</dl>}
    </>),
    (totals.length > 0 || trophies.length > 0) && slide("badges", "Les récompenses", trophies.length > 0
      ? <><Badges title={counted(trophies.length, "trophée de groupe", "trophées de groupe")} badges={trophies.slice(0, 4)} more={trophies.length - 4} />{totals.length > 0 && <p>{totals.join(" · ")}</p>}</>
      : <><Kicker>Tous ensemble</Kicker><h2>{totals.join(" et ")}</h2></>),
    moments && slide("moments", "Les moments forts", <>
      <Kicker>À retenir</Kicker><h2>Les moments forts</h2>
      <dl className="v6-bilan-list">
        {moments.months && <div><dt>{moments.months.list.length > 1 ? "Mois les plus animés" : "Mois le plus animé"}</dt><dd>{moments.months.list.map(monthLabel).join(", ")}</dd><dd>{bandLabel(moments.months.nights)}{moments.months.list.length > 1 && " chacun"}</dd></div>}
        {moments.table !== null && <div><dt>Grandes tablées</dt><dd>{moments.table} joueurs ou plus, au moins {SERVER_MIN_NIGHTS} fois</dd></div>}
      </dl>
    </>),
  ].filter((value): value is RecapSlide => Boolean(value));
  return {
    slides,
    share: shareText(`L’année ${year} de ${community} sur GameNight`, [
      recap.nights > 0 && bandLabel(recap.nights),
      games.length > 0 && `${games.length > 1 ? "Jeux" : "Jeu"} de l’année : ${games.map((game) => game.name).join(", ")}`,
      tower && tower.challenges > 0 && `${counted(tower.challenges, "défi réussi", "défis réussis")} et ${counted(tower.floors, "étage gagné", "étages gagnés")} dans la Tour`,
      ...totals,
      trophies.length > 0 && counted(trophies.length, "trophée de groupe", "trophées de groupe"),
    ]),
  };
}

const slide = (id: string, label: string, content: ReactNode): RecapSlide => ({ id, label, content });

const Kicker = ({ children }: { children: ReactNode }) => <p className="v6-bilan-kicker">{children}</p>;

function Big({ value, unit, children }: { value: number; unit: string; children: ReactNode }) {
  return <><h2 className="v6-bilan-big"><b>{value.toLocaleString("fr-FR")}</b> {unit}</h2><p className="v6-bilan-under">{children}</p></>;
}

/** `bands` : bilan du serveur, des paliers et une liste sans rang. */
function Games({ title, games, bands = false }: { title: string; games: (RecapGame & { nights: number })[]; bands?: boolean }) {
  const List = bands ? "ul" : "ol";
  return (
    <><h2>{title}</h2><List className="v6-bilan-rows">{games.map((game) => (
      <li key={game.id}><Cover name={game.name} src={game.cover} /><span><b>{game.name}</b><small>{(bands ? bandLabel : nightsLabel)(game.nights)}</small></span></li>
    ))}</List></>
  );
}

function Players({ title, players, bands = false }: { title: string; players: RecapPlayer[]; bands?: boolean }) {
  const List = bands ? "ul" : "ol";
  return (
    <><h2>{title}</h2><List className="v6-bilan-rows">{players.map((player) => (
      <li key={player.id}>
        <V6Photo src={player.avatar} size={56} fallback={<Avatar src={null} alt={player.name} size={56} />}><Avatar src={player.avatar} alt="" size={56} /></V6Photo>
        <span><b>{player.name}{player.me && " (toi)"}</b><small>{bands ? bandLabel(player.nights) : `${nightsLabel(player.nights)} ensemble`}</small></span>
      </li>
    ))}</List></>
  );
}

function Badges({ title, badges, more }: { title: string; badges: RecapBadge[]; more: number }) {
  return (
    <><h2>{title}</h2><ul className="v6-bilan-rows v6-bilan-badges">{badges.map((badge) => <li key={badge.name}><i aria-hidden="true">{badge.icon}</i><b>{badge.name}</b></li>)}</ul>{more > 0 && <p>et {more} de plus</p>}</>
  );
}

function Moments({ moments, exploits }: { moments: PlayerRecap["moments"]; exploits: string[] }) {
  return (
    <dl className="v6-bilan-list">
      {moments && <>
        <div><dt>Première soirée</dt><dd>le {dayLabel(moments.first.at)}{moments.first.game && `, sur ${moments.first.game}`}</dd></div>
        {moments.busiest.nights > 1 && <div><dt>Ton mois le plus rempli</dt><dd>{monthLabel(moments.busiest.month)}, {nightsLabel(moments.busiest.nights)}</dd></div>}
        {moments.biggest !== null && <div><dt>Plus grande tablée</dt><dd>{counted(moments.biggest, "joueur")}</dd></div>}
      </>}
      {exploits.length > 0 && <div><dt>{exploits.length > 1 ? "Tes exploits" : "Ton exploit"}</dt>{exploits.map((line) => <dd key={line}>{line}</dd>)}</div>}
    </dl>
  );
}
