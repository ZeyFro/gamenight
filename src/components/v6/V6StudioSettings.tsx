import Link from "next/link";
import { saveCustomizationAction, setEffectsPreferenceAction } from "@/app/profil/personnalisation/actions";
import { TowerSeasonBadges, TowerSeasonTitles } from "@/components/TowerSeasonHonours";
import { UnsavedChangesHint } from "@/components/UnsavedChangesHint";
import { Button } from "@/components/ui/Button";
import { SHOWCASE_MAX, SHOWCASE_MIN } from "@/lib/profile-cosmetics";
import type { CustomizationState } from "@/lib/profile-customization";
import type { WeeklyShopScreen } from "@/lib/shop/screen-reads";
import type { getTowerSeasonHonoursForProfile } from "@/lib/tower-season-awards";
import { badgeLabel } from "@/lib/visible-labels";

/** Ce que la maquette ne montre pas et que les pages actuelles font déjà : semaine prochaine, vitrine de badges, effets animés, distinctions Tower. */
export function V6StudioSettings({ state, honours, next, showcaseOpen = false }: {
  /** `null` : personnalisation éteinte. */
  state: Pick<CustomizationState, "customization" | "unlockedBadges" | "effectsEnabled"> | null;
  honours: Awaited<ReturnType<typeof getTowerSeasonHonoursForProfile>> | null;
  next: WeeklyShopScreen["next"] | null;
  /** Vitrine refusée : elle se rouvre pour être corrigée. */
  showcaseOpen?: boolean;
}) {
  const showcase = new Set(state?.customization?.showcaseBadgeIds ?? []);
  if (!state && !next?.offers.length) return null;
  return (
    <div className="v6-shop-settings">
      {next && next.offers.length > 0 && (
        <details className="gn-card v6-card">
          <summary>Semaine prochaine</summary>
          <p className="v6-muted">{next.notice}</p>
          <ul className="v6-shop-next">
            {next.offers.map((offer) => <li key={`${offer.kind}:${offer.itemId}`}><span><b>{offer.name}</b><small>{offer.typeLabel}</small></span><b>{offer.priceXp.toLocaleString("fr-FR")} XP</b></li>)}
          </ul>
        </details>
      )}
      {state && (
        <>
          <details id="vitrine" open={showcaseOpen} className="gn-card v6-card">
            <summary>Vitrine de badges</summary>
            <p className="v6-muted">Choisis {SHOWCASE_MIN} à {SHOWCASE_MAX} badges débloqués à montrer sur ton profil, ou aucun pour masquer la vitrine.</p>
            {state.unlockedBadges.length === 0 ? <p className="v6-muted">Tu n’as encore débloqué aucun badge.</p> : (
              <form action={saveCustomizationAction}>
                <input type="hidden" name="only" value="showcase" />
                <div className="v6-shop-badges">
                  {state.unlockedBadges.map((badge) => (
                    <label key={badge.id}><input type="checkbox" name="showcase" value={badge.id} defaultChecked={showcase.has(badge.id)} /><span aria-hidden>{badge.icon}</span> {badgeLabel(badge.name)}</label>
                  ))}
                </div>
                <div className="v6-row items-center"><Button type="submit">Enregistrer la vitrine</Button><UnsavedChangesHint /></div>
              </form>
            )}
          </details>
          <section className="gn-card v6-card" aria-labelledby="effets-animes">
            <h2 id="effets-animes">Effets animés des profils</h2>
            <p className="v6-muted">Pour toi, quand tu regardes un profil : {state.effectsEnabled ? "effets activés" : "effets désactivés"}. Ils sont aussi coupés si ton appareil demande de réduire les animations.</p>
            <form action={setEffectsPreferenceAction} className="v6-row">
              <input type="hidden" name="effects" value={state.effectsEnabled ? "off" : "on"} />
              <Button type="submit">{state.effectsEnabled ? "Désactiver les effets" : "Activer les effets"}</Button>
            </form>
          </section>
          {honours && (
            <section className="gn-card v6-card" aria-labelledby="distinctions-tower">
              <h2 id="distinctions-tower">Distinctions de saison The Tower</h2>
              <p className="v6-muted">
                Attribuées automatiquement au podium de chaque saison, jamais achetables. Le titre et le cadre restent jusqu’à la fin de la saison suivante ; le badge et l’entrée au <Link href="/tower/hall-of-fame" className="text-accent underline">Panthéon</Link> sont gardés à vie.
              </p>
              {honours.badges.length === 0
                ? <p className="v6-muted">Aucune distinction pour l’instant : termine une saison sur le podium.</p>
                : <div className="mt-3 flex flex-col gap-2"><div className="flex flex-wrap gap-2"><TowerSeasonTitles honours={honours} /></div><TowerSeasonBadges honours={honours} /></div>}
            </section>
          )}
        </>
      )}
    </div>
  );
}
