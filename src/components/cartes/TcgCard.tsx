import Image from "next/image";
import type { CSSProperties } from "react";
import type { CardView } from "@/lib/tcg/card-view";
import { rarityLabel, rarityStyle } from "@/lib/tcg/rarity-display";
import { CardBackArt, TowerSeal } from "./TowerArt";
import styles from "./TcgCard.module.css";

/** `fill` : prend toute la largeur du parent (éventail, grille). */
export type TcgCardSize = "small" | "medium" | "large" | "fill";

interface SharedProps {
  size?: TcgCardSize;
  className?: string;
}

/** Une carte de dos ne reçoit AUCUNE donnée : rien ne peut fuiter dans la page. */
export type TcgCardProps = SharedProps &
  (
    | { side?: "front"; card: CardView; isNew?: boolean; quantity?: number; eager?: boolean }
    | { side: "back"; card?: never; isNew?: never; quantity?: never; eager?: never }
  );

/** Une image de carte est la carte entière (docs/IMPORT_CARTES.md) : les textes dessinés par le composant ne servent
 *  alors qu'aux lecteurs d'écran.
 *
 *  La carte, partout dans l'application. Uniquement des `span` : utilisable dans un bouton ou un lien. */
export function TcgCard(props: TcgCardProps) {
  const frame = [styles.frame, styles[props.size ?? "medium"], props.className].filter(Boolean).join(" ");
  if (props.side === "back") {
    return (
      <span className={frame}>
        <span className={`${styles.card} ${styles.back}`}>
          <CardBackArt className={styles.engraving} />
          <span className="sr-only">Carte face cachée</span>
        </span>
      </span>
    );
  }
  const { card, isNew = false, quantity, eager = false } = props;
  return (
    <span className={frame} style={rarityStyle(card.rarity)} data-rarity={card.rarity}>
      <span
        className={`${styles.card} ${card.image ? styles.printed : ""} ${card.rarity === "SUMMIT" ? styles.holo : ""}`}
        style={card.image ? ({ "--card-art": `url("${card.image}")` } as CSSProperties) : undefined}
      >
        {card.image ? (
          <Image src={card.image} alt={card.imageAlt} width={800} height={1120} unoptimized loading={eager ? "eager" : "lazy"} draggable={false} className={styles.image} />
        ) : (
          <span className={styles.placeholder}><TowerSeal className={styles.placeholderSeal} /></span>
        )}
        {["RARE", "LEGENDARY", "MYTHIC"].includes(card.rarity) && <span className={styles.motion} aria-hidden="true" data-motion />}
        <span className={`${styles.top} ${isNew || quantity !== undefined ? styles.badged : ""}`}>
          <span className={styles.game}>{card.game}</span>
          {card.number !== null && <span className={styles.number}><span className="sr-only">Numéro </span><span aria-hidden="true">N° </span>{card.number}</span>}
        </span>
        <span className={styles.bottom}>
          <span className={styles.rarity}>{rarityLabel(card.rarity)}{card.exclusive && " · Exclusive"}</span>
          <span className={styles.name}>{card.name}</span>
          {card.quote && <span className={styles.quote}>« {card.quote} »</span>}
        </span>
      </span>
      {isNew && <span className={styles.new}>Nouvelle</span>}
      {quantity !== undefined && (
        <span className={styles.quantity}>
          <span aria-hidden="true">×{quantity}</span>
          <span className="sr-only">{quantity} {quantity > 1 ? "exemplaires" : "exemplaire"}</span>
        </span>
      )}
    </span>
  );
}
