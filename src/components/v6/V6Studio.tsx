"use client";

import { useState } from "react";
import { AuraPortrait } from "@/components/auras/AuraPortrait";
import { IdentityCard } from "@/components/app/IdentityCard";
import { ProfileCosmeticsRoot, StyledName } from "@/components/ProfileCosmetics";
import { ResetCountdown } from "@/components/missions/ResetCountdown";
import { Button } from "@/components/ui/Button";
import { tryOn, type Identity } from "@/lib/identity";
import { isRetiredFromShop, isRotationOnly, PROFILE_COSMETICS, PROFILE_KIND_LABELS, type ProfileCosmetic, type ProfileCosmeticKind } from "@/lib/profile-cosmetics";
import { rarityStyle } from "@/lib/tcg/rarity-display";
import { cosmeticRarity, cosmeticRarityLabel, STUDIO_TABS } from "./cosmetic-rarity";

type Filter = "week" | "all" | "mine";
const FILTERS: { id: Filter; label: string }[] = [{ id: "all", label: "Tout" }, { id: "week", label: "Cette semaine" }, { id: "mine", label: "À moi" }];
const number = new Intl.NumberFormat("fr-FR");

export interface V6StudioProps {
  /** L'identité telle qu'elle est ENREGISTRÉE : l'essayage se pose dessus sans rien écrire. */
  identity: Identity;
  balance: number;
  ownedIds: ReadonlySet<string>;
  equipped: Partial<Record<ProfileCosmeticKind, string>>;
  /** Articles en vente dans la boutique de la semaine. */
  weekIds: ReadonlySet<string>;
  weekEndsAt: Date;
  renderedAt: Date;
  onBuy: (item: ProfileCosmetic) => void;
  onEquip: (item: ProfileCosmetic) => void;
  onRemove: (kind: ProfileCosmeticKind) => void;
}

/** Boutique et Personnalisation dans un seul écran : on voit l'objet, on l'essaie, on l'achète et on le porte au même endroit. */
export function V6Studio({ identity, balance, ownedIds, equipped, weekIds, weekEndsAt, renderedAt, onBuy, onEquip, onRemove }: V6StudioProps) {
  const [tab, setTab] = useState(STUDIO_TABS[0].id);
  const [filter, setFilter] = useState<Filter>("all");
  const [tries, setTries] = useState<Partial<Record<ProfileCosmeticKind, ProfileCosmetic>>>({});
  const [last, setLast] = useState<ProfileCosmetic | null>(null);
  const [replay, setReplay] = useState(0);
  const kinds = STUDIO_TABS.find((t) => t.id === tab)!.kinds;
  const visible = (item: ProfileCosmetic) => !isRetiredFromShop(item) && !(item.kind === "FRAME_FX" && !item.id.startsWith("aura-"));
  const mine = (item: ProfileCosmetic) => ownedIds.has(item.id);
  const items = PROFILE_COSMETICS.filter((i) => kinds.includes(i.kind) && (visible(i) || mine(i)) && (filter === "all" || (filter === "mine" ? mine(i) : weekIds.has(i.id))));
  const preview = Object.values(tries).reduce<Identity>((id, item) => tryOn(id, { itemId: item.id, cosmeticKind: item.kind, value: null }), identity);
  const trying = Object.values(tries).filter((i) => equipped[i.kind] !== i.id);

  function pick(item: ProfileCosmetic) {
    setLast(item);
    setReplay((n) => n + 1);
    setTries((t) => { const next = { ...t }; if (t[item.kind]?.id === item.id) delete next[item.kind]; else next[item.kind] = item; return next; });
  }
  function reset() { setTries({}); setLast(null); }

  return (
    <div className="v6-page">
      <header className="v6-title">
        <div><h1>Boutique</h1><p>Clique sur un objet pour l’essayer. Rien n’est payé avant que tu confirmes.</p></div>
        <p className="v6-balance"><b>{number.format(balance)}</b> XP à dépenser</p>
      </header>
      <div className="v6-studio">
        <aside className="v6-try gn-card v6-card" aria-label="Essayage">
          <div className="v6-try-card" key={last?.kind === "ENTRANCE" ? replay : "card"}><IdentityCard identity={preview} /></div>
          <div className="v6-try-side" aria-live="polite">
            {last ? <Action item={last} owned={mine(last)} worn={equipped[last.kind] === last.id} onSale={!isRotationOnly(last) || weekIds.has(last.id)} balance={balance} onBuy={onBuy} onEquip={onEquip} onRemove={onRemove} /> : <p className="v6-muted">Essaie une aura, une couleur, une police… tout se cumule ici.</p>}
            {trying.length > 0 && <button type="button" className="v6-link" onClick={reset}>Annuler l’essai ({trying.length})</button>}
          </div>
        </aside>
        <section aria-label="Objets" className="v6-shelf">
          <div className="v6-tabs" role="group" aria-label="Type d’objet">{STUDIO_TABS.map((t) => <button key={t.id} type="button" aria-pressed={t.id === tab} onClick={() => setTab(t.id)}>{t.label}</button>)}</div>
          <div className="v6-filters" role="group" aria-label="Filtrer">
            {FILTERS.map((f) => <button key={f.id} type="button" aria-pressed={f.id === filter} onClick={() => setFilter(f.id)}>{f.label}</button>)}
            <span>Nouvelle sélection dans <ResetCountdown resetsAt={weekEndsAt.getTime()} renderedAt={renderedAt.getTime()} /></span>
          </div>
          {items.length === 0 ? <p className="v6-empty">{filter === "mine" ? "Tu n’as encore rien ici." : "Rien dans cette catégorie cette semaine."}</p> : (
            <ul className="v6-tiles">
              {items.map((item) => (
                <li key={item.id} style={rarityStyle(cosmeticRarity(item))}>
                  <button type="button" className="v6-tile" aria-pressed={tries[item.kind]?.id === item.id} onClick={() => pick(item)}>
                    {weekIds.has(item.id) && <em>Cette semaine</em>}
                    <span className="v6-object"><ObjectView item={item} identity={identity} /></span>
                    <span className="v6-tile-name"><b>{item.name}</b><small>{cosmeticRarityLabel(item)}</small></span>
                    <span className="v6-tile-price">{equipped[item.kind] === item.id ? "Porté" : mine(item) ? "À toi" : item.acquisition.mode !== "SHOP" ? "À gagner" : isRotationOnly(item) && !weekIds.has(item.id) ? "Reviendra" : `${number.format(item.acquisition.price)} XP`}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/** L'objet lui-même, en grand, jamais son nom dans une liste. */
function ObjectView({ item, identity }: { item: ProfileCosmetic; identity: Identity }) {
  const view = tryOn({ ...identity, presentation: null }, { itemId: item.id, cosmeticKind: item.kind, value: null }).presentation;
  switch (item.kind) {
    case "FRAME_FX": return <AuraPortrait src={identity.avatar} name={identity.name} size={68} auraId={item.id} reserveAura decorative />;
    case "NAME_STYLE": case "NAME_FONT": return <ProfileCosmeticsRoot view={view} className="v6-object-name"><StyledName name={identity.name} view={view} /></ProfileCosmeticsRoot>;
    case "PROFILE_TITLE": return <span className="v6-object-title">{item.name}</span>;
    default: return <ProfileCosmeticsRoot view={view && { ...view, entrance: null }} className={`v6-object-card ${item.kind === "ENTRANCE" ? `v6-loop-${item.id}` : ""}`}><i /><b><StyledName name={identity.name} view={view} /></b></ProfileCosmeticsRoot>;
  }
}

function Action({ item, owned, worn, onSale, balance, onBuy, onEquip, onRemove }: { item: ProfileCosmetic; owned: boolean; worn: boolean; onSale: boolean; balance: number } & Pick<V6StudioProps, "onBuy" | "onEquip" | "onRemove">) {
  const { acquisition } = item;
  const price = acquisition.mode === "SHOP" ? acquisition.price : null;
  return (
    <div className="v6-action" style={rarityStyle(cosmeticRarity(item))}>
      <p><small>{PROFILE_KIND_LABELS[item.kind]} · {cosmeticRarityLabel(item)}</small><b>{item.name}</b><span>{item.description}</span></p>
      {worn ? <Button type="button" onClick={() => onRemove(item.kind)}>Retirer</Button>
        : owned ? <Button type="button" variant="primary" onClick={() => onEquip(item)}>Porter</Button>
        : price === null ? <p className="v6-hint">{acquisition.mode === "SHOP" ? "" : acquisition.hint}</p>
        : !onSale ? <p className="v6-hint">Pas en vente cette semaine. Elle reviendra dans une prochaine sélection.</p>
        : price > balance ? <p className="v6-hint">Il te manque {number.format(price - balance)} XP.</p>
        : <Button type="button" variant="primary" onClick={() => onBuy(item)}>Acheter pour {number.format(price)} XP</Button>}
    </div>
  );
}
