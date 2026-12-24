"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Image from "next/image";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { buyShopOfferAction, equipShopCosmeticAction, unequipShopCosmeticAction } from "@/app/profil/boutique/rotation-actions";
import { IdentityCard } from "@/components/app/IdentityCard";
import { CardsIcon } from "@/components/icons";
import { Countdown } from "@/components/shop/Countdown";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { AURA_RARITY_LABELS, getAura } from "@/lib/auras";
import { tryOn, type Identity } from "@/lib/identity";
import type { ActionResult } from "@/lib/session-member";
import type { ShopCosmeticView, ShopCurrentOffer, ShopInventoryEntry, ShopPreviewOffer, WeeklyShopScreen } from "@/lib/shop/screen-reads";

type Tab = "week" | "mine" | "next";
type Entry = { key: string; name: string; typeLabel: string; description: string | null; note: string; cosmetic: ShopCosmeticView | null; offer?: ShopPreviewOffer; current?: ShopCurrentOffer; owned?: ShopInventoryEntry };

const xp = (amount: number) => `${amount.toLocaleString("fr-FR")} XP`;
const SOURCE_LABELS: Record<ShopInventoryEntry["source"], string> = { ROTATION_PURCHASE: "Acheté", SHOP_PURCHASE: "Acheté", EARNED: "Gagné", BOOSTER: "Soutien du serveur" };

function rarityLabel({ cosmetic, offer }: Entry): string | null {
  if (offer?.rarity) return AURA_RARITY_LABELS[offer.rarity];
  const aura = cosmetic && getAura(cosmetic.itemId);
  return aura ? AURA_RARITY_LABELS[aura.rarity] : null;
}

function Picture({ entry, identity }: { entry: Entry; identity: Identity }) {
  if (entry.cosmetic) return <IdentityCard identity={tryOn(identity, entry.cosmetic)} mini />;
  const image = entry.offer?.card?.image;
  return (
    <span className="gn-identity gn-identity-mini gn-shop-art">
      {image ? <Image src={image} alt="" width={90} height={126} className="rounded-lg object-cover" /> : <CardsIcon aria-hidden="true" className="h-16 w-16" />}
    </span>
  );
}

/** Boutique de la semaine : offres, aperçu sur son profil, achat confirmé, équipement et semaine suivante. */
export function WeeklyShop({ screen, identity }: { screen: WeeklyShopScreen; identity: Identity }) {
  const [tab, setTab] = useState<Tab>("week");
  const [picked, setPicked] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const preview = useRef<HTMLDivElement>(null);
  const inventory = new Map(screen.inventory.map((item) => [item.itemId, item]));

  const entries: Record<Tab, Entry[]> = {
    week: screen.current.offers.map((offer) => ({
      key: offer.id, name: offer.name, typeLabel: offer.typeLabel, description: offer.description, cosmetic: offer.cosmetic, offer, current: offer, owned: inventory.get(offer.itemId),
      note: offer.purchased >= offer.limit ? "Acheté" : offer.owned ? "Possédé" : offer.buyBlocker?.code === "no_cards" ? "Bientôt" : offer.limit > 1 ? `${xp(offer.priceXp)} · ${offer.purchased}/${offer.limit}` : xp(offer.priceXp),
    })),
    mine: screen.inventory.map((item) => ({ key: item.itemId, name: item.name, typeLabel: item.typeLabel, description: item.description, cosmetic: item, owned: item, note: item.equipped ? "Équipé" : SOURCE_LABELS[item.source] })),
    next: screen.next.offers.map((offer) => ({ key: `${offer.kind}:${offer.itemId}`, name: offer.name, typeLabel: offer.typeLabel, description: offer.description, cosmetic: offer.cosmetic, offer, note: xp(offer.priceXp) })),
  };
  const list = entries[tab];
  const selected = list.find((entry) => entry.key === picked) ?? null;
  const worn = screen.equipped.find((item) => item.cosmeticKind === "PROFILE_TITLE");
  const hiddenTitle = selected?.cosmetic?.cosmeticKind === "TITLE" && worn;

  function open(next: Tab) {
    setTab(next);
    setPicked(null);
  }

  function pick(entry: Entry) {
    setPicked(entry.key === picked ? null : entry.key);
    const box = preview.current?.getBoundingClientRect();
    if (entry.key !== picked && box && (box.top < 0 || box.top > window.innerHeight - 120)) {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      preview.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
    }
  }

  function run(action: () => Promise<ActionResult<object>>, success: string) {
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) toast.success(success);
        else toast.error(result.error);
      } catch {
        // Réseau coupé pendant l'appel : l'issue est inconnue, le moteur refuse de toute façon un second débit.
        toast.error("Connexion perdue. Recharge la page pour voir si l'action a abouti.");
      }
      setConfirming(false);
    });
  }

  const offer = selected?.current;
  const owned = selected?.owned;
  return (
    <section aria-labelledby="weekly-shop" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="weekly-shop" className="text-xl font-bold">Boutique de la semaine</h2>
          <p className="text-sm text-muted">Tu as <b className="text-foreground">{xp(screen.xpBalance)}</b> à dépenser. Ton niveau ne baisse jamais.</p>
        </div>
        <Countdown key={screen.current.weekKey} msRemaining={screen.current.msRemaining} />
      </div>
      <div role="group" aria-label="Affichage de la boutique" className="flex flex-wrap gap-2">
        {([["week", "Cette semaine"], ["mine", `À moi · ${entries.mine.length}`], ["next", "Semaine prochaine"]] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => open(id)} className="gn-chip-button">{label}</button>
        ))}
      </div>
      {tab === "next" && <p className="text-sm text-muted">{screen.next.notice}</p>}

      <div className="gn-shop-cols">
        <div ref={preview} className="gn-shop-preview">
          <Card className="flex flex-col gap-3">
            <h3 className="font-bold">Sur mon profil</h3>
            <IdentityCard identity={selected?.cosmetic ? tryOn(identity, selected.cosmetic) : identity} />
            <div aria-live="polite" className="flex flex-col gap-1">
              {selected ? (
                <>
                  <p className="font-bold">{selected.name} <span className="font-normal text-muted">· {[selected.typeLabel, rarityLabel(selected)].filter(Boolean).join(" · ")}</span></p>
                  {selected.description && <p className="text-sm text-muted">{selected.description}</p>}
                  {hiddenTitle && !owned?.equipped && <p className="text-sm text-muted">Pour l’afficher, retire d’abord ton titre « {worn.name} ».</p>}
                </>
              ) : <p className="text-sm text-muted">Choisis un article pour l’essayer. Rien n’est enregistré.</p>}
            </div>
            {offer && !offer.owned && (
              <>
                <Button type="button" variant="primary" disabled={pending || offer.buyBlocker !== null} onClick={() => setConfirming(true)}>Acheter · {xp(offer.priceXp)}</Button>
                {offer.limit > 1 && <p className="text-sm text-muted">{offer.purchased} sur {offer.limit} achetés cette semaine.</p>}
                {offer.buyBlocker && <p className="text-sm text-muted">{offer.buyBlocker.message}</p>}
              </>
            )}
            {owned && (owned.canEquip ? (
              owned.equipped
                ? <Button type="button" disabled={pending} onClick={() => run(() => unequipShopCosmeticAction({ itemId: owned.itemId }), `${owned.name} retiré.`)}>Retirer</Button>
                : <Button type="button" variant="primary" disabled={pending} onClick={() => run(() => equipShopCosmeticAction({ itemId: owned.itemId }), `${owned.name} équipé.`)}>Équiper</Button>
            ) : <p className="text-sm text-muted">La personnalisation du profil n’est pas encore ouverte.</p>)}
          </Card>
        </div>

        {list.length === 0 ? (
          <Card><p className="text-sm text-muted">{tab === "mine" ? "Tu n’as encore aucun article. Ceux que tu achètes ou gagnes arrivent ici." : "Aucune offre pour le moment."}</p></Card>
        ) : (
          <ul className="gn-shop-grid">
            {list.map((entry) => (
              <li key={entry.key}>
                <button type="button" aria-pressed={entry.key === picked} onClick={() => pick(entry)} className="gn-product" aria-label={`${entry.name}, ${entry.typeLabel}, ${entry.note}`}>
                  <Picture entry={entry} identity={identity} />
                  <b className="break-words px-1">{entry.name}</b>
                  <span className="px-1 text-xs text-muted">{[entry.typeLabel, rarityLabel(entry)].filter(Boolean).join(" · ")}</span>
                  <span className="mt-auto px-1 text-sm font-semibold text-accent">{entry.note}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Dialog.Root open={confirming && Boolean(offer)} onOpenChange={(next) => { if (!pending) setConfirming(next); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/70" />
          <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-border bg-surface p-4 pb-6 sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-sm sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:p-6">
            {offer && (
              <>
                <Dialog.Title className="text-lg font-semibold text-foreground">Acheter {offer.name} ?</Dialog.Title>
                <Dialog.Description className="mt-2 text-sm text-muted">{xp(offer.priceXp)} seront débités. Il te restera {xp(Math.max(0, screen.xpBalance - offer.priceXp))}. Ton niveau ne change pas.</Dialog.Description>
                <div className="mt-4 flex gap-3">
                  <Dialog.Close asChild><Button type="button" className="flex-1" disabled={pending}>Annuler</Button></Dialog.Close>
                  <Button type="button" variant="primary" className="flex-1" disabled={pending} onClick={() => run(() => buyShopOfferAction({ offerId: offer.id, alreadyPurchased: offer.purchased }), `${offer.name} est à toi.`)}>{pending ? "Achat…" : "Confirmer"}</Button>
                </div>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
