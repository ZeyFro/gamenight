import { count, formatNumber } from "@/components/cartes/album-format";
import { craftProgress } from "@/lib/tcg/craft-progress";
import { rarityLabel, rarityStyle } from "@/lib/tcg/rarity-display";
import type { PityScreen } from "@/lib/tcg/pity-service";
import type { WorkshopScreen } from "@/lib/tcg/screen-reads";
import "./v6-complements.css";

/** Jauge de recyclage : progression vers la prochaine fabrication, et ce que valent les doublons libres. */
export function V6CraftGauge({ screen }: { screen: Pick<WorkshopScreen, "scales" | "recyclable"> }) {
  return (
    <ul className="v6-gauges" aria-label="Prochaine fabrication par rareté">
      {screen.scales.map(({ rarity, fragments, craftCost }) => {
        if (craftCost === null) return null;
        const { ready, toward, cost, percent } = craftProgress(fragments, craftCost);
        const spare = screen.recyclable.reduce((sum, card) => (card.rarity === rarity ? sum + card.spare * card.fragmentsPerCopy : sum), 0);
        return (
          <li key={rarity} style={rarityStyle(rarity)}>
            <p><b>{rarityLabel(rarity)}</b><span>{formatNumber(toward)} / {formatNumber(cost)}</span></p>
            <span className="v6-gauge-bar" aria-hidden="true"><i style={{ width: `${percent}%` }} /></span>
            <small>{ready > 0 ? `${count(ready, "fabrication prête", "fabrications prêtes")}` : `Encore ${count(cost - toward, "fragment")}`}{spare > 0 && ` · tes doublons en valent\u00a0${formatNumber(spare)}`}</small>
          </li>
        );
      })}
    </ul>
  );
}

/** Compteur seulement : dit clairement qu'il ne change aucune chance. */
export function V6Pity({ since, target }: PityScreen) {
  return (
    <section className="gn-card v6-card v6-pity" aria-labelledby="sans-legendaire">
      <h2 id="sans-legendaire">Depuis ta dernière Légendaire</h2>
      <p><b>{count(since, "booster ouvert", "boosters ouverts")}</b> sans carte Légendaire, Mythique ou Sommet.</p>
      <span className="v6-gauge-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (since * 100) / target)}%` }} /></span>
      <small>Repère : {target} boosters. Ce compteur ne change pas tes chances de tirage.</small>
    </section>
  );
}
