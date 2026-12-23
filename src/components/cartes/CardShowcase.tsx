import type { ProfileCardsView } from "@/lib/tcg/screen-reads";
import { TcgCard } from "./TcgCard";
import styles from "./CardShowcase.module.css";

/**
 * Carte d'avatar et vitrine d'un membre, en LECTURE SEULE : ni action, ni lecture en base, ni état. `null` si le membre n'a rien choisi.
 * Usage et contrôle d'accès à la fiche : docs/CARTES_MISSIONS_ECRANS.md, « Vitrine sur un profil ».
 */
export function CardShowcase({ cards: { avatar, showcase }, className = "" }: { cards: ProfileCardsView; className?: string }) {
  if (!avatar && showcase.length === 0) return null;
  return (
    <div role="group" aria-label="Cartes mises en avant" className={`${styles.showcase} ${className}`}>
      {avatar && (
        <figure className={styles.avatar}>
          <figcaption>Avatar</figcaption>
          <TcgCard card={avatar} size="fill" />
        </figure>
      )}
      {showcase.length > 0 && (
        <figure className={styles.cards}>
          <figcaption>Vitrine</figcaption>
          <ul>{showcase.map((card) => <li key={card.cardId}><TcgCard card={card} size="fill" /></li>)}</ul>
        </figure>
      )}
    </div>
  );
}
