import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { writeCommunityIdForUser } from "@/lib/community-stats";
import { getCustomizationState } from "@/lib/profile-customization";
import {
  PROFILE_COSMETICS,
  PROFILE_KIND_FIELD,
  PROFILE_KIND_LABELS,
  PROFILE_COSMETIC_KINDS,
  SHOWCASE_MAX,
  SHOWCASE_MIN,
  isProfileCustomizationEnabled,
  isAwaitingRule,
  isRetiredFromShop,
  isRotationOnly,
} from "@/lib/profile-cosmetics";
import { isShopRotationEnabled } from "@/lib/shop/config";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { pageMetadata } from "@/lib/page-title";
import { badgeLabel } from "@/lib/visible-labels";
import { isClosedAlbumReward } from "@/lib/tcg/album-reward-service";
import { isClosedDuoReward } from "@/lib/friend-card-rules";
import { saveCustomizationAction, setEffectsPreferenceAction } from "./actions";
import { getTowerSeasonHonoursForProfile } from "@/lib/tower-season-awards";
import { isTowerSeasonAwardsEnabled } from "@/lib/tower-season-awards-rules";
import { TowerSeasonBadges, TowerSeasonTitles } from "@/components/TowerSeasonHonours";
import { isV6Enabled } from "@/lib/v6";
import { UnsavedChangesHint } from "@/components/UnsavedChangesHint";

export const metadata = pageMetadata("Personnalisation du profil");

const STATUS_MESSAGES: Record<string, string> = {
  saved: "Personnalisation enregistrée.",
  effects_saved: "Préférence d'effets enregistrée.",
  disabled: "La personnalisation du profil n'est pas activée.",
  invalid: "Choix invalide.",
  not_owned: "Tu dois posséder un élément pour l'équiper.",
  showcase_too_few: `La vitrine doit contenir au moins ${SHOWCASE_MIN} badges (ou aucun).`,
  showcase_too_many: `La vitrine ne peut pas dépasser ${SHOWCASE_MAX} badges.`,
  showcase_duplicate: "Un badge ne peut figurer qu'une fois dans la vitrine.",
  showcase_locked: "Seuls les badges que tu as débloqués peuvent figurer dans la vitrine.",
  no_community: "Choisis une communauté pour personnaliser ton profil.",
  busy: "Trop de requêtes : réessaie dans un instant.",
};

function acquisitionLabel(item: (typeof PROFILE_COSMETICS)[number]): string {
  const a = item.acquisition;
  if (isRotationOnly(item)) return "Boutique de la semaine, quand elle y est proposée";
  if (a.mode === "SHOP") return `Boutique XP : ${a.price} XP`;
  return `${a.mode === "EARNED" ? "À gagner" : "Exclusif boosters"} : ${a.hint}`;
}

export default async function ProfileCustomizationPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  if (!isProfileCustomizationEnabled()) notFound();
  // V6 : tout ce que fait cette page est dans la boutique, ouverte sur « À moi ».
  if (isV6Enabled()) redirect("/profil/boutique?vue=moi");
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const communityId = await writeCommunityIdForUser(user.id);
  if (!communityId) redirect("/profil");
  const [state, query, towerHonours] = await Promise.all([
    getCustomizationState(user.id, communityId),
    searchParams,
    getTowerSeasonHonoursForProfile(user.id, user.id),
  ]);
  const showcase = new Set(state.customization?.showcaseBadgeIds ?? []);

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h2 className="text-xl font-semibold text-foreground">Personnalisation du profil</h2>
        <p className="mt-1 text-sm text-muted">
          Purement décoratif : aucun avantage de jeu (ni étage, ni XP, ni priorité). Les éléments gagnés ne s’achètent pas ;
          les autres s’achètent dans la <Link href="/profil/boutique" className="text-accent hover:underline">boutique XP</Link>.
        </p>
      </div>
      {query.status && STATUS_MESSAGES[query.status] && (
        <p role="status" className="rounded-lg border border-border bg-surface p-3 text-sm text-foreground">{STATUS_MESSAGES[query.status]}</p>
      )}

      <Card className="p-4 sm:p-4">
        <form action={setEffectsPreferenceAction} className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-foreground">Effets animés des profils</h3>
            <p className="text-sm text-muted">
              Pour toi, quand tu regardes un profil : {state.effectsEnabled ? "effets activés" : "effets désactivés"}. Les effets sont aussi
              coupés si ton appareil demande de réduire les animations.
            </p>
          </div>
          <input type="hidden" name="effects" value={state.effectsEnabled ? "off" : "on"} />
          <Button type="submit" size="sm" variant="secondary">{state.effectsEnabled ? "Désactiver les effets" : "Activer les effets"}</Button>
        </form>
      </Card>

      {isTowerSeasonAwardsEnabled() && (
        <Card className="p-4 sm:p-4">
          <h3 className="font-semibold text-foreground">Distinctions de saison The Tower</h3>
          <p className="text-sm text-muted">
            Attribuées automatiquement au podium de chaque saison, jamais achetables. Le titre et le cadre restent jusqu’à la fin de la
            saison suivante ; le badge et l’entrée au <Link href="/tower/hall-of-fame" className="text-accent hover:underline">Panthéon</Link> sont gardés à vie.
          </p>
          {towerHonours.badges.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Aucune distinction pour l’instant : termine une saison sur le podium.</p>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              <div className="flex flex-wrap gap-2"><TowerSeasonTitles honours={towerHonours} /></div>
              <TowerSeasonBadges honours={towerHonours} />
            </div>
          )}
        </Card>
      )}

      <form action={saveCustomizationAction} className="flex flex-col gap-5">
        {PROFILE_COSMETIC_KINDS.map((kind) => {
          const field = PROFILE_KIND_FIELD[kind];
          const current = state.customization?.[field] ?? "";
          const owned = PROFILE_COSMETICS.filter((item) => item.kind === kind && state.owned.has(item.id));
          const locked = PROFILE_COSMETICS.filter((item) => item.kind === kind && !state.owned.has(item.id));
          // C089 : un choix enregistré (ex. « Cadre Soutien ») reste affiché même si le droit n'est pas actif à cet
          // instant (fin de boost, synchro en cours) — sinon le menu retombait sur « Aucun » à chaque rechargement
          // et le prochain enregistrement effaçait le choix.
          const paused = locked.find((item) => item.id === current) ?? null;
          // À qui ne le possède pas, on ne propose que ce qui peut s'obtenir : ni article retiré, ni aura dont la boutique de la
          // semaine est éteinte, ni récompense encore sans condition, ni récompense d'un album de cartes encore fermé.
          const obtainable = locked.filter(
            (item) => !isRetiredFromShop(item) && !isClosedAlbumReward(item) && !isClosedDuoReward(item) && !isAwaitingRule(item) && (!isRotationOnly(item) || isShopRotationEnabled()),
          );
          const selected = current && (state.owned.has(current) || paused) ? current : "";
          return (
            <fieldset key={kind} className="flex flex-col gap-2 rounded-xl border border-border p-4">
              <legend className="px-1 text-base font-semibold text-foreground">{PROFILE_KIND_LABELS[kind]}</legend>
              <label className="text-sm text-muted" htmlFor={`pc-${field}`}>Équipé</label>
              <select id={`pc-${field}`} name={field} defaultValue={selected} className="rounded-lg border border-border bg-surface px-3 py-2 text-foreground">
                <option value="">Aucun</option>
                {owned.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                {paused && <option value={paused.id}>{paused.name} (en pause : droit non actif)</option>}
              </select>
              {obtainable.length > 0 && (
                <ul className="mt-1 flex flex-col gap-1 text-sm text-muted">
                  {obtainable.map((item) => (
                    <li key={item.id}><span className="font-medium text-foreground">{item.name}</span> (verrouillé) · {acquisitionLabel(item)}</li>
                  ))}
                </ul>
              )}
            </fieldset>
          );
        })}

        <fieldset className="flex flex-col gap-2 rounded-xl border border-border p-4">
          <legend className="px-1 text-base font-semibold text-foreground">Vitrine de badges</legend>
          <p className="text-sm text-muted">Choisis {SHOWCASE_MIN} à {SHOWCASE_MAX} badges débloqués, ou aucun pour masquer la vitrine.</p>
          {state.unlockedBadges.length === 0 ? (
            <p className="text-sm text-muted">Tu n’as encore débloqué aucun badge.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {state.unlockedBadges.map((badge) => (
                <label key={badge.id} className="flex items-center gap-2 text-sm text-foreground">
                  <input type="checkbox" name="showcase" value={badge.id} defaultChecked={showcase.has(badge.id)} />
                  <span aria-hidden>{badge.icon}</span> {badgeLabel(badge.name)}
                </label>
              ))}
            </div>
          )}
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">Enregistrer</Button>
          <UnsavedChangesHint savedMessage={query.status === "saved" ? STATUS_MESSAGES.saved : undefined} />
        </div>
      </form>
    </section>
  );
}
