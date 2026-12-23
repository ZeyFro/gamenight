import Link from "next/link";
import { AuraLayer } from "@/components/auras/AuraLayer";
import { isAuraId } from "@/lib/auras";
import { PROFILE_KIND_LABELS } from "@/lib/profile-cosmetics";
import type { AlbumRewardsScreen } from "@/lib/tcg/screen-reads";
import { albumGameHref, count, formatDay } from "./album-format";
import styles from "./Album.module.css";

/** Récompenses d'un jeu complet : ce qui est gagné et ce qui reste à gagner. Seul endroit de l'application qui les montre. */
export function AlbumRewards({ rewards, customizationOpen }: { rewards: AlbumRewardsScreen; customizationOpen: boolean }) {
  const { completedGames, badges, cosmetics } = rewards;
  const items = [
    ...badges.map(({ id, icon, name, description, obtainedAt }) => ({ id, icon, kind: "Badge", name, description, obtainedAt })),
    ...cosmetics.map(({ id, kind, name, description, obtainedAt }) => ({ id, icon: "✦", kind: PROFILE_KIND_LABELS[kind], name, description, obtainedAt })),
  ];
  if (items.length === 0 && completedGames.length === 0) return null;
  const won = completedGames.length > 0;
  return (
    <section className={`${styles.rewards} ${won ? styles.won : ""}`} aria-labelledby="album-recompenses">
      <h2 id="album-recompenses">{won ? "Album complet : ta récompense" : "Complète un jeu, gagne une récompense"}</h2>
      <p>{won ? "Gagnée une fois pour toutes, même si de nouvelles cartes arrivent." : "Réunis toutes les cartes d'un jeu, exclusives comprises. Un seul jeu suffit."}</p>
      <ul className={styles.rewardList}>
        {items.map((item) => (
          <li key={item.id} className={item.obtainedAt ? styles.obtained : undefined}>
            {isAuraId(item.id) ? (
              // Vrai dessin de l'aura, autour d'un rond qui tient la place de la photo.
              <span aria-hidden="true" className={styles.rewardAura}><AuraLayer id={item.id} /><span /></span>
            ) : (
              <span aria-hidden="true" className={styles.rewardIcon}>{item.icon}</span>
            )}
            <span className={styles.rewardText}>
              <small>{item.kind}</small>
              <strong>{item.name}</strong>
              <span>{item.description}</span>
              <em>{item.obtainedAt ? `Obtenu le ${formatDay(item.obtainedAt)}` : "À gagner"}</em>
            </span>
          </li>
        ))}
      </ul>
      {won && (
        <ul className={styles.completedList}>
          {completedGames.map((game) => (
            <li key={game.key}>
              <Link href={albumGameHref(game.key)}>{game.name}</Link>
              <span>complété le {formatDay(game.completedAt)}{game.missing > 0 && ` · ${count(game.missing, "carte")} à trouver depuis`}</span>
            </li>
          ))}
        </ul>
      )}
      {customizationOpen && cosmetics.some((item) => item.obtainedAt) && (
        <Link href="/profil/personnalisation" className={styles.rewardLink}>Équiper sur mon profil <span aria-hidden="true">→</span></Link>
      )}
    </section>
  );
}
