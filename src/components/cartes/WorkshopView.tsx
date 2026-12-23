import { rarityLabel, rarityStyle } from "@/lib/tcg/rarity-display";
import type { WorkshopScreen } from "@/lib/tcg/screen-reads";
import { count, formatNumber } from "./album-format";
import { CraftSection } from "./CraftSection";
import { RecycleSection } from "./RecycleSection";
import styles from "./Workshop.module.css";

/** Atelier : fragments, fabrication, recyclage. `albumOpen` : l'album est ouvert, on peut y renvoyer. */
export function WorkshopView({ screen, albumOpen }: { screen: WorkshopScreen; albumOpen: boolean }) {
  return (
    <>
      <section className={styles.fragments} aria-labelledby="atelier-fragments">
        <h2 id="atelier-fragments">Tes fragments</h2>
        <dl>
          {screen.scales.map(({ rarity, fragments, recycleGain }) => (
            <div key={rarity} style={rarityStyle(rarity)}>
              <dt>{rarityLabel(rarity)}</dt>
              <dd>{formatNumber(fragments)}</dd>
              <dd>+{formatNumber(recycleGain)} par doublon</dd>
            </div>
          ))}
        </dl>
        <p>Recycle tes doublons pour gagner des fragments, puis fabrique les cartes qui te manquent{screen.missing.total > 0 && ` (${count(screen.missing.total, "carte")} encore à trouver)`}.</p>
      </section>
      <CraftSection games={screen.craft} albumOpen={albumOpen} />
      <RecycleSection cards={screen.recyclable} withoutScale={screen.raritiesWithoutScale.map(rarityLabel)} />
    </>
  );
}
