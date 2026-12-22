import Link from "next/link";
import type { AlbumGame } from "@/lib/tcg/album-game-rules";
import { rarityLabel, rarityStyle } from "@/lib/tcg/rarity-display";
import { albumGameHref, count, formatNumber } from "./album-format";
import { ProgressBar } from "./AlbumProgress";
import { CardBackArt } from "./TowerArt";
import styles from "./Album.module.css";

/** Un jeu par vignette : des nombres seulement, jamais une carte manquante. */
export function AlbumGames({ games }: { games: AlbumGame[] }) {
  return (
    <ul className={styles.games}>
      {games.map((game) => <li key={game.key}><GameTile game={game} /></li>)}
    </ul>
  );
}

function GameTile({ game: { key, name, completion, missingExclusive, byRarity, retiredOwned } }: { game: AlbumGame }) {
  const complete = completion.total > 0 && completion.missing === 0;
  return (
    <Link href={albumGameHref(key)} className={`${styles.game} ${complete ? styles.complete : ""}`}>
      <span className={styles.stack}><CardBackArt /></span>
      <span className={styles.gameText}>
        <strong>{name}</strong>
        <span className={styles.gameCount}>{formatNumber(completion.owned)} sur {formatNumber(completion.total)} · {completion.percent} %</span>
        <ProgressBar percent={completion.percent} />
        <span className={styles.rarities}>
          {byRarity.map((row) => (
            <span key={row.rarity} style={rarityStyle(row.rarity)}>
              <span className="sr-only">{rarityLabel(row.rarity)} : {row.owned} sur {row.total}. </span>
              <span aria-hidden="true">{row.owned}/{row.total}</span>
            </span>
          ))}
        </span>
        <span className={styles.gameMissing}>{tileNote(completion.missing, completion.total, missingExclusive, retiredOwned)}</span>
      </span>
    </Link>
  );
}

function tileNote(missing: number, total: number, exclusive: number, retired: number): string {
  if (total === 0) return `${count(retired, "carte")} hors catalogue`;
  if (missing === 0) return "Complet";
  return `${count(missing, "manquante")}${exclusive > 0 ? `, dont ${count(exclusive, "exclusive")}` : ""}`;
}
