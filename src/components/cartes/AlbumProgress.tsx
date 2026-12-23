import type { CSSProperties } from "react";
import type { AlbumCount } from "@/lib/tcg/album-game-rules";
import { formatNumber, missingSentence } from "./album-format";
import styles from "./Album.module.css";

/** Purement visuelle : le même chiffre est toujours écrit à côté. */
export function ProgressBar({ percent }: { percent: number }) {
  return <span aria-hidden="true" className={styles.bar}><span style={{ "--part": `${percent}%` } as CSSProperties} /></span>;
}

/** Bandeau de progression : tout l'album, ou un jeu. */
export function AlbumHero({ title, completion, missingExclusive, note }: {
  title: string;
  completion: AlbumCount;
  missingExclusive: number;
  note?: string;
}) {
  return (
    <section className={styles.hero} aria-labelledby="album-progression">
      <div>
        <h2 id="album-progression">{title}</h2>
        <p>{completion.total === 0 ? "Aucune carte à collectionner pour l'instant." : missingSentence(completion.missing, missingExclusive)}</p>
        {note && <p className={styles.heroNote}>{note}</p>}
      </div>
      <p className={styles.heroCount}><strong>{completion.percent} %</strong> <span>{formatNumber(completion.owned)} sur {formatNumber(completion.total)}</span></p>
      <ProgressBar percent={completion.percent} />
    </section>
  );
}
