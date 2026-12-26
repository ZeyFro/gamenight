import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { writeCommunityIdForUser } from "@/lib/community-stats";
import Link from "next/link";
import { getShopState, XP_SHOP_ITEMS } from "@/lib/xp-shop";
import { PROFILE_COSMETIC_KINDS, PROFILE_KIND_LABELS, getProfileCosmetic, isProfileCustomizationEnabled, profileShopItems } from "@/lib/profile-cosmetics";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { buyShopItemAction, equipShopItemAction } from "./actions";
import { pageMetadata } from "@/lib/page-title";
import { WeeklyShop } from "@/components/shop/WeeklyShop";
import { isNewDesignEnabled } from "@/lib/appearance";
import { loadOwnIdentity } from "@/lib/home-v5";
import { getWeeklyShopScreen } from "./rotation-reads";
import { V6Boutique } from "@/components/v6/V6Boutique";
import { isV6Enabled } from "@/lib/v6";

export const metadata = pageMetadata("Boutique XP");

const KIND_LABELS = { TITLE: "Titres", FRAME: "Cadres", COLOR: "Couleurs" };
const STATUS_MESSAGES: Record<string, string> = {
  purchased: "Achat effectué.",
  owned: "Tu possèdes déjà cet objet.",
  insufficient: "Ton solde XP est insuffisant.",
  equipped: "Équipement mis à jour.",
  not_owned: "Tu dois posséder cet objet pour l’équiper.",
  invalid: "Objet invalide.",
  locked: "Ce rayon n’est pas encore ouvert à ton grade. Rien n’a été débité.",
  unavailable: "Cette communauté n’est plus accessible.",
  no_community: "Choisis une communauté pour utiliser sa réserve d’XP.",
  busy: "La boutique est occupée. Rien n’a été débité : réessaie dans un instant.",
};

export default async function XpShopPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; vue?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const communityId = await writeCommunityIdForUser(user.id);
  if (!communityId) redirect("/profil");
  if (isV6Enabled()) {
    const { status, vue } = await searchParams;
    return <V6Boutique user={user} communityId={communityId} status={status} view={vue} />;
  }
  const [{ balance, ownedIds, equipped }, query] = await Promise.all([
    getShopState(user.id, communityId),
    searchParams,
  ]);

  // Boutique de la semaine (SHOP_ROTATION_ENABLED), écran de la V5.2 : affichée avec le nouveau design seulement.
  const weekly = isNewDesignEnabled() ? await getWeeklyShopScreen() : null;
  const weeklyShop = weekly?.state === "ok" ? <WeeklyShop screen={weekly} identity={await loadOwnIdentity(user)} /> : null;

  const profileEnabled = isProfileCustomizationEnabled();
  const profileItems = profileEnabled ? profileShopItems() : [];

  const permanent = (
    <section className="flex flex-col gap-5">
      <div>
        <h2 className="text-xl font-semibold text-foreground">Boutique XP</h2>
        <p className="mt-1 text-sm text-muted">Solde dépensable de cette communauté : {balance} XP</p>
        <p className="mt-1 text-sm text-muted">Les achats conservent ta progression, ton niveau et ton grade.</p>
      </div>
      {query.status && STATUS_MESSAGES[query.status] && (
        <p role="status" className="rounded-lg border border-border bg-surface p-3 text-sm text-foreground">
          {STATUS_MESSAGES[query.status]}
        </p>
      )}
      {/* Un article retiré de la vente reste visible, donc équipable, chez ses acheteurs seulement. */}
      {(["TITLE", "FRAME", "COLOR"] as const).map((kind) => ({ kind, items: XP_SHOP_ITEMS.filter((item) => item.kind === kind && (!item.retired || ownedIds.has(item.id))) })).filter(({ items }) => items.length > 0).map(({ kind, items }) => (
        <section key={kind} className="flex flex-col gap-3" aria-labelledby={`shop-${kind}`}>
          <h3 id={`shop-${kind}`} className="text-lg font-semibold text-foreground">{KIND_LABELS[kind]}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {items.map((item) => {
              const owned = ownedIds.has(item.id);
              const isEquipped = equipped[kind] === item.id;
              return (
                <Card key={item.id} className="flex items-center justify-between gap-4 p-4">
                  <div className="min-w-0">
                    <p className="font-medium text-foreground" style={kind === "COLOR" ? { color: item.value } : undefined}>{item.name}</p>
                    <p className="text-sm text-muted">{owned ? "Possédé" : `${item.price} XP`}{isEquipped ? " · Équipé" : ""}</p>
                  </div>
                  {owned ? (
                    <form action={equipShopItemAction} className="flex shrink-0 gap-2">
                      <input type="hidden" name="kind" value={kind} />
                      <input type="hidden" name="itemId" value={item.id} />
                      <Button type="submit" size="sm" variant={isEquipped ? "secondary" : "primary"} disabled={isEquipped} aria-label={`Équiper ${item.name}`}>
                        {isEquipped ? "Équipé" : "Équiper"}
                      </Button>
                    </form>
                  ) : (
                    <form action={buyShopItemAction} className="shrink-0">
                      <input type="hidden" name="itemId" value={item.id} />
                      <Button type="submit" size="sm" variant="secondary" aria-label={`Acheter ${item.name} pour ${item.price} XP`}>Acheter</Button>
                    </form>
                  )}
                </Card>
              );
            })}
          </div>
          {equipped[kind] && (
            <form action={equipShopItemAction}>
              <input type="hidden" name="kind" value={kind} />
              <input type="hidden" name="itemId" value="" />
              <Button type="submit" size="sm" variant="ghost">Retirer l’équipement</Button>
            </form>
          )}
        </section>
      ))}
      {profileItems.length > 0 && (
        <section className="flex flex-col gap-4" aria-labelledby="shop-profile">
          <div>
            <h3 id="shop-profile" className="text-lg font-semibold text-foreground">Personnalisation du profil</h3>
            <p className="mt-1 text-sm text-muted">
              Décoratif uniquement, sans avantage de jeu. Les éléments gagnés (étages, grades, saisons, tournois, défis) et les exclusifs
              boosters ne s’achètent pas. Équipe-les depuis <Link href="/profil/personnalisation" className="text-accent hover:underline">Personnalisation</Link>.
            </p>
          </div>
          {PROFILE_COSMETIC_KINDS.map((kind) => {
            const items = profileItems.filter((item) => item.kind === kind);
            if (items.length === 0) return null;
            return (
              <div key={kind} className="flex flex-col gap-2">
                <h4 className="font-medium text-foreground">{PROFILE_KIND_LABELS[kind]}</h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  {items.map((item) => {
                    const owned = ownedIds.has(item.id);
                    return (
                      <Card key={item.id} className="flex items-center justify-between gap-4 p-4">
                        <div className="min-w-0">
                          <p className="font-medium text-foreground">{item.name}</p>
                          <p className="text-sm text-muted">{getProfileCosmetic(item.id)?.description}</p>
                          <p className="text-sm text-muted">{owned ? "Possédé" : `${item.price} XP`}</p>
                        </div>
                        {!owned && (
                          <form action={buyShopItemAction} className="shrink-0">
                            <input type="hidden" name="itemId" value={item.id} />
                            <Button type="submit" size="sm" variant="secondary" aria-label={`Acheter ${item.name} pour ${item.price} XP`}>Acheter</Button>
                          </form>
                        )}
                      </Card>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>
      )}
    </section>
  );
  if (!weeklyShop) return permanent;
  // Boutique permanente repliée sous celle de la semaine, ouverte au retour d'un achat pour montrer son résultat.
  return (
    <div className="flex flex-col gap-6">
      {weeklyShop}
      <details open={Boolean(query.status)} className="border-t border-border pt-4">
        <summary className="flex min-h-11 cursor-pointer items-center font-bold text-foreground">Toujours en vente : titres, couleurs et effets</summary>
        <div className="pt-4">{permanent}</div>
      </details>
    </div>
  );
}
