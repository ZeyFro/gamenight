"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Image from "next/image";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { buyShopItemAction, equipShopItemAction } from "@/app/profil/boutique/actions";
import { buyShopOfferAction, equipShopCosmeticAction, unequipShopCosmeticAction } from "@/app/profil/boutique/rotation-actions";
import { saveCustomizationAction } from "@/app/profil/personnalisation/actions";
import { IdentityBanner } from "@/components/app/IdentityBanner";
import { IdentityCard } from "@/components/app/IdentityCard";
import { AuraPortrait } from "@/components/auras/AuraPortrait";
import { CardsIcon, LockIcon } from "@/components/icons";
import { useSwipeTabs } from "@/components/SwipeTabs";
import { RefreshAtReset, ResetCountdown } from "@/components/missions/ResetCountdown";
import { LiftDoors } from "@/components/cosmetic-art";
import { BannerFx, ProfileCosmeticsRoot, StyledName } from "@/components/ProfileCosmetics";
import { Button } from "@/components/ui/Button";
import { AURA_RARITY_LABELS } from "@/lib/auras";
import { tryOn, type Identity } from "@/lib/identity";
import { PROFILE_KIND_FIELD, type ProfileCosmeticKind } from "@/lib/profile-cosmetics";
import { RATE_LIMIT_MESSAGE } from "@/lib/rate-limit";
import type { ActionResult } from "@/lib/session-member";
import { rarityStyle } from "@/lib/tcg/rarity-display";
import type { StudioItem, StudioItemKind } from "./studio-items";
import { V6PortraitPhoto } from "./V6Photo";
import "./v6-boutique.css";

/** Où l'essayage se colle sur téléphone (`top` de v6.css) et sa hauteur une fois réduit. */
const TRY_TOP = 72;
const TRY_COMPACT = 72;

export type StudioFilter = "week" | "all" | "mine";
const FILTERS: { id: StudioFilter; label: string }[] = [{ id: "all", label: "Tout" }, { id: "week", label: "Cette semaine" }, { id: "mine", label: "À moi" }];
const number = new Intl.NumberFormat("fr-FR");
const mine = ({ status }: StudioItem) => status === "worn" || status === "owned" || status === "paused";
const chosen = ({ status }: StudioItem) => status === "worn" || status === "paused";
const isLegacy = (kind: StudioItemKind): kind is "TITLE" | "COLOR" | "FRAME" => kind === "TITLE" || kind === "COLOR" || kind === "FRAME";

/** Résultat d'une action qui redirige vers la page avec `?status=` : le message arrive alors par `notice`. */
const REDIRECTED = Symbol("redirigé");
type Outcome = ActionResult<object> | typeof REDIRECTED;

export interface V6StudioProps {
  /** L'identité telle qu'elle est ENREGISTRÉE : l'essayage se pose dessus sans rien écrire. */
  identity: Identity;
  balance: number;
  items: readonly StudioItem[];
  tabs: readonly { id: string; label: string; locked?: string | null }[];
  /** « Niveau 5 · Argent », seulement quand les rayons par grade sont allumés (V08). */
  level?: string | null;
  /** Fin de la semaine, `null` si la boutique de la semaine est éteinte : ni filtre, ni compte à rebours. */
  weekEndsAt: number | null;
  renderedAt: number;
  /** Boutique de la semaine allumée : ses actions équipent un article à la fois et répondent sans recharger. */
  rotationOpen: boolean;
  initialTab?: string;
  initialFilter: StudioFilter;
  /** Résultat de la dernière action (`?status=`). */
  notice: { ok: boolean; text: string } | null;
  /** Semaine prochaine, vitrine de badges et préférences. */
  children?: ReactNode;
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

/** Ces actions redirigent toujours, sauf quand la limite de débit les arrête avant toute écriture. */
async function redirecting(action: (data: FormData) => Promise<void>, fields: Record<string, string>): Promise<Outcome> {
  try {
    await action(form(fields));
  } catch (error) {
    try {
      unstable_rethrow(error);
    } catch {
      return REDIRECTED; // La navigation est déjà faite par Next ; relancer l'erreur viderait l'essayage.
    }
    throw error;
  }
  return { ok: false, reason: "rate_limited", error: RATE_LIMIT_MESSAGE };
}

/** Boutique et Personnalisation dans un seul écran : on voit l'objet, on l'essaie, on l'achète et on le porte au même endroit. */
export function V6Studio({ identity, balance, items, tabs, weekEndsAt, renderedAt, rotationOpen, initialTab, initialFilter, notice, level = null, children }: V6StudioProps) {
  const [tab, setTab] = useState(() => initialTab || (initialFilter === "mine" && tabs.find(({ id }) => items.some((item) => item.tab === id && mine(item)))?.id) || (tabs.find(({ locked }) => !locked) ?? tabs[0])?.id);
  const tabIndex = tabs.findIndex(({ id }) => id === tab);
  useSwipeTabs({
    priority: 2,
    onPrevious: tabIndex > 0 ? () => setTab(tabs[tabIndex - 1].id) : undefined,
    onNext: tabIndex >= 0 && tabIndex < tabs.length - 1 ? () => setTab(tabs[tabIndex + 1].id) : undefined,
  });
  const [filter, setFilter] = useState<StudioFilter>(initialFilter);
  const [tries, setTries] = useState<Partial<Record<StudioItemKind, string>>>({});
  const [lastId, setLastId] = useState<string | null>(null);
  const [replay, setReplay] = useState(0);
  const [confirming, setConfirming] = useState<StudioItem | null>(null);
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);
  const awaiting = useRef(true);
  const panel = useRef<HTMLElement>(null);

  // Téléphone : une fois l'essayage collé en haut et dépassé, il se réduit (photo, pseudo, bouton). La hauteur libérée
  // est rendue au rayon (`--v6-try-freed`) : la page ne saute pas, et le seuil ne peut pas osciller.
  const [compact, setCompact] = useState(false);
  const fullHeight = useRef(0);
  useEffect(() => {
    const update = () => {
      const aside = panel.current;
      if (!aside?.parentElement) return;
      if (!aside.hasAttribute("data-compact")) fullHeight.current = aside.offsetHeight;
      setCompact(window.matchMedia("(max-width: 860px)").matches && fullHeight.current > TRY_COMPACT
        && aside.parentElement.getBoundingClientRect().top < TRY_TOP - (fullHeight.current - TRY_COMPACT));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => { window.removeEventListener("scroll", update); window.removeEventListener("resize", update); };
  }, []);
  useLayoutEffect(() => {
    const aside = panel.current;
    aside?.parentElement?.style.setProperty("--v6-try-freed", `${compact ? Math.max(0, fullHeight.current - aside.offsetHeight) : 0}px`);
  });

  const byId = new Map(items.map((item) => [item.id, item]));
  const last = (lastId && byId.get(lastId)) || null;
  const tried = Object.values(tries).flatMap((id) => byId.get(id) ?? []);
  const locked = tabs.find(({ id }) => id === tab)?.locked;
  const filters = FILTERS.filter(({ id }) => id !== "week" || weekEndsAt !== null);
  const shown = items.filter((item) => item.tab === tab && (filter === "all" || (filter === "mine" ? mine(item) : item.inWeek)));
  const extras = filter === "week" ? items.filter((item) => item.kind === "WEEKLY_EXTRA") : [];
  // Un ancien titre se pose avant un titre de profil, qui passe devant lui à l'affichage.
  const preview = [...tried].sort((a, b) => Number(isLegacy(b.kind)) - Number(isLegacy(a.kind)))
    .reduce<Identity>((id, item) => tryOn(id, { itemId: item.id, cosmeticKind: item.kind, value: item.value }), identity);
  const trying = tried.filter((item) => item.status !== "worn");
  const wornTitle = last?.kind === "TITLE" ? items.find((item) => item.kind === "PROFILE_TITLE" && item.status === "worn") : undefined;
  const hidden = wornTitle ? `Pour l’afficher, retire d’abord ton titre « ${wornTitle.name} ».`
    : (last?.kind === "BANNER_FX" || last?.kind === "CARD_THEME") && identity.bannerUrl ? "Ta bannière importée passe devant sur ta carte. Pour le voir en entier, retire-la dans les paramètres du profil." : null;

  // Le résultat est annoncé une fois, puis retiré de l'adresse : recharger la page ne le répète pas.
  useEffect(() => {
    if (!notice || !awaiting.current) return;
    awaiting.current = false;
    if (notice.ok) toast.success(notice.text);
    else toast.error(notice.text);
    const url = new URL(window.location.href);
    url.searchParams.delete("status");
    window.history.replaceState(null, "", url);
  }, [notice, renderedAt]);

  function pick(item: StudioItem) {
    setLastId(item.id);
    setReplay((n) => n + 1);
    if (item.kind === "WEEKLY_EXTRA") return;
    setTries((t) => { const next = { ...t }; if (t[item.kind] === item.id) delete next[item.kind]; else next[item.kind] = item.id; return next; });
  }
  function reset() { setTries({}); setLastId(null); }

  function run(action: () => Promise<Outcome>, success: string, done?: () => void) {
    if (busy.current) return;
    busy.current = true;
    startTransition(async () => {
      try {
        const result = await action();
        if (result !== REDIRECTED) {
          if (result.ok) toast.success(success);
          else toast.error(result.error);
        }
        if (result === REDIRECTED || result.ok) done?.();
      } catch {
        // Réseau coupé pendant l'appel : l'issue est inconnue, le serveur refuse de toute façon un second débit.
        toast.error("Connexion perdue. Recharge la page pour voir si l'action a abouti.");
      } finally {
        busy.current = false;
        setConfirming(null);
      }
    });
  }

  /** Ces actions répondent par une redirection : leur message arrive avec la page. */
  async function viaPage(action: (data: FormData) => Promise<void>, fields: Record<string, string>) {
    awaiting.current = true;
    try {
      const result = await redirecting(action, fields);
      if (result !== REDIRECTED) awaiting.current = false;
      return result;
    } catch (error) {
      awaiting.current = false;
      throw error;
    }
  }

  function buy(item: StudioItem) {
    const { offer } = item;
    run(
      () => offer ? buyShopOfferAction({ offerId: offer.id, alreadyPurchased: offer.purchased }) : viaPage(buyShopItemAction, { itemId: item.id }),
      item.kind === "WEEKLY_EXTRA" ? "Achat effectué." : `${item.name} est à toi.`,
    );
  }

  /** Un seul type d'objet change : les autres choix et la vitrine de badges ne sont pas envoyés. */
  function wear(item: StudioItem, on: boolean) {
    const field = isLegacy(item.kind) ? null : PROFILE_KIND_FIELD[item.kind as ProfileCosmeticKind];
    const itemId = on ? item.id : "";
    run(
      () => rotationOpen ? (on ? equipShopCosmeticAction : unequipShopCosmeticAction)({ itemId: item.id })
        : field ? viaPage(saveCustomizationAction, { only: field, [field]: itemId })
        : viaPage(equipShopItemAction, { kind: item.kind, itemId }),
      on ? `Tu portes ${item.name}.` : `${item.name} retiré.`,
      on ? undefined : () => setTries((t) => { const next = { ...t }; if (t[item.kind] === item.id) delete next[item.kind]; return next; }),
    );
  }

  const tile = (item: StudioItem) => (
    <li key={item.id} className="v6-shop-item" style={rarityStyle(item.rarity)}>
      <button type="button" className="v6-tile" aria-pressed={item.kind === "WEEKLY_EXTRA" ? lastId === item.id : tries[item.kind] === item.id} onClick={() => pick(item)}>
        {item.inWeek && <em>Cette semaine</em>}
        <span className="v6-object" aria-hidden="true"><ObjectView item={item} identity={identity} /></span>
        <span className="v6-tile-name"><b>{item.name}</b><small>{item.kind === "WEEKLY_EXTRA" ? item.typeLabel : AURA_RARITY_LABELS[item.rarity]}</small></span>
        <span className="v6-tile-price">{priceText(item)}</span>
      </button>
      {lastId === item.id && <a href="#essayage" className="v6-shop-jump">Aller à l’essayage</a>}
    </li>
  );

  return (
    <div className="v6-page" aria-busy={pending}>
      {weekEndsAt !== null && <RefreshAtReset resetsAt={weekEndsAt} />}
      <header className="v6-title">
        <div>
          <h1>Boutique</h1><p>Clique sur un objet pour l’essayer. Rien n’est payé avant que tu confirmes.</p>
          {/* Hors du rayon : sur téléphone, l’essayage collé en haut recouvre tout ce qui défile sous lui. */}
          {weekEndsAt !== null && <p>Nouvelle sélection dans <ResetCountdown resetsAt={weekEndsAt} renderedAt={renderedAt} /></p>}
        </div>
        <p className="v6-balance"><b>{number.format(balance)}</b> XP à dépenser</p>
      </header>
      <div className="v6-studio">
        <aside ref={panel} id="essayage" tabIndex={-1} className="v6-try gn-card v6-card" aria-label="Essayage" data-compact={compact || undefined}>
          <div className="v6-try-card" key={last?.kind === "ENTRANCE" ? replay : "card"}><IdentityCard identity={preview} photo={<V6PortraitPhoto src={identity.avatar} name={identity.name} size={96} />} /></div>
          <div className="v6-try-side" aria-live="polite">
            {last ? <Action item={last} balance={balance} pending={pending} hidden={hidden} onBuy={setConfirming} onWear={wear} /> : <p className="v6-muted">Essaie une aura, une couleur, une police… tout se cumule ici.</p>}
            {trying.length > 0 && <button type="button" className="v6-link" onClick={reset}>Annuler l’essai ({trying.length})</button>}
          </div>
        </aside>
        <section aria-label="Objets" className="v6-shelf">
          {tabs.length > 0 && <div className="v6-tabs" role="group" aria-label="Type d’objet">{tabs.map((t) => <button key={t.id} type="button" aria-pressed={t.id === tab} onClick={() => setTab(t.id)}>{t.label}{t.locked && <><LockIcon className="v6-shop-lock" /><span className="sr-only"> (fermé)</span></>}</button>)}</div>}
          <div className="v6-filters" role="group" aria-label="Filtrer">
            {filters.map((f) => <button key={f.id} type="button" aria-pressed={f.id === filter} onClick={() => setFilter(f.id)}>{f.label}</button>)}
          </div>
          {locked && <p className="v6-hint v6-shop-locked"><b>Rayon fermé.</b> {locked} Tu es {level}. Ce que tu as déjà reste à toi.</p>}
          {shown.length === 0
            ? <p className="v6-empty">{filter === "mine" ? "Tu n’as encore rien ici." : filter === "week" ? "Rien dans cette catégorie cette semaine." : "Rien à montrer pour le moment."}</p>
            : <ul className="v6-tiles">{shown.map(tile)}</ul>}
          {extras.length > 0 && (
            <>
              <h2 className="v6-shop-extra">Aussi cette semaine</h2>
              <ul className="v6-tiles">{extras.map(tile)}</ul>
            </>
          )}
        </section>
      </div>
      {children}

      <Dialog.Root open={confirming !== null} onOpenChange={(open) => { if (!open && !pending) setConfirming(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/70" />
          <Dialog.Content onCloseAutoFocus={(event) => { event.preventDefault(); panel.current?.focus({ preventScroll: true }); }} className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-border bg-surface p-4 pb-6 sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-sm sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:p-6">
            {confirming?.price != null && (
              <>
                <Dialog.Title className="text-lg font-semibold text-foreground">Acheter {confirming.name} ?</Dialog.Title>
                <Dialog.Description className="mt-2 text-sm text-muted">{number.format(confirming.price)} XP seront débités. Il te restera {number.format(Math.max(0, balance - confirming.price))} XP. Ton niveau ne change pas.</Dialog.Description>
                <div className="mt-4 flex gap-3">
                  <Dialog.Close asChild><Button type="button" className="flex-1" disabled={pending}>Annuler</Button></Dialog.Close>
                  <Button type="button" variant="primary" className="flex-1" disabled={pending} onClick={() => buy(confirming)}>{pending ? "Achat…" : "Confirmer"}</Button>
                </div>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

function priceText(item: StudioItem): string {
  switch (item.status) {
    case "worn": return "Porté";
    case "paused": return "Choisi, en pause";
    case "owned": return "À toi";
    case "locked":
    case "earn": return item.milestone ?? "À gagner";
    case "later": return "Reviendra";
    case "unavailable": return "Pas disponible";
    case "sold": return "Acheté";
    case "soon": return "Bientôt";
    case "sale": return `${number.format(item.price ?? 0)} XP${item.offer && item.offer.limit > 1 ? ` · ${item.offer.purchased}/${item.offer.limit}` : ""}`;
  }
}

/** L'objet lui-même, en grand, jamais son nom dans une liste. */
function ObjectView({ item, identity }: { item: StudioItem; identity: Identity }) {
  // Le reste de la présentation est retiré, sauf la préférence « effets animés » du membre.
  const bare = identity.presentation && { ...identity.presentation, nameFont: null, nameStyle: null, cardTheme: null, frameFx: null, bannerFx: null, effect: null, title: null, entrance: null };
  const view = tryOn({ ...identity, presentation: bare }, { itemId: item.id, cosmeticKind: item.kind, value: null }).presentation;
  const portrait = (size: number, aura?: string) => <AuraPortrait src={identity.avatar} photo={<V6PortraitPhoto src={identity.avatar} name={identity.name} size={size} />} name={identity.name} size={size} auraId={aura} reserveAura={aura !== undefined} decorative />;
  switch (item.kind) {
    case "FRAME_FX": return item.id.startsWith("aura-")
      ? portrait(68, item.id)
      : <span className="v6-shop-frame"><i className={`pc-frame pc-${item.id}`} />{portrait(68)}</span>;
    case "FRAME": return <span className="v6-shop-ring" style={{ borderColor: item.value ?? undefined }}>{portrait(68)}</span>;
    case "COLOR": return <span className="v6-object-name" style={{ color: item.value ?? undefined }}>{identity.name}</span>;
    case "NAME_STYLE": case "NAME_FONT": return <ProfileCosmeticsRoot view={view} className="v6-object-name"><StyledName name={identity.name} view={view} /></ProfileCosmeticsRoot>;
    case "TITLE": case "PROFILE_TITLE": return <span className="v6-object-title">{item.name}</span>;
    case "BANNER_FX": return <BannerFx id={item.id} className="v6-shop-banner" />;
    case "WEEKLY_EXTRA": return item.image ? <Image src={item.image} alt="" width={96} height={134} className="rounded-lg object-cover" /> : <CardsIcon className="h-16 w-16" />;
    default: return <ProfileCosmeticsRoot view={view && { ...view, entrance: null }} className={`v6-object-card ${item.kind === "ENTRANCE" && view?.effectsEnabled ? `v6-loop-${item.id}` : ""}`}><IdentityBanner url={identity.bannerUrl} still={identity.stillBannerUrl} />{identity.avatar ? portrait(38) : <i />}<b><StyledName name={identity.name} view={view} /></b>{item.id === "entrance-lift" && <LiftDoors />}</ProfileCosmeticsRoot>;
  }
}

function Action({ item, balance, pending, hidden, onBuy, onWear }: { item: StudioItem; balance: number; pending: boolean; hidden: string | null; onBuy: (item: StudioItem) => void; onWear: (item: StudioItem, on: boolean) => void }) {
  const { price, status, hint } = item;
  return (
    <div className="v6-action" style={rarityStyle(item.rarity)}>
      <p><small>{item.typeLabel} · {AURA_RARITY_LABELS[item.rarity]}</small><b>{item.name}</b>{item.description && <span>{item.description}</span>}</p>
      {hidden && <p className="v6-hint">{hidden}</p>}
      {hint && <p className="v6-hint">{hint}</p>}
      {mine(item) && item.canEquip && (chosen(item)
        ? <Button type="button" aria-disabled={pending} onClick={() => onWear(item, false)}>Retirer</Button>
        : <Button type="button" variant="primary" aria-disabled={pending} onClick={() => onWear(item, true)}>Porter</Button>)}
      {(status === "sale" || status === "soon") && price !== null && (status === "sale" && price > balance
        ? <p className="v6-hint">Il te manque {number.format(price - balance)} XP.</p>
        : <Button type="button" variant="primary" disabled={pending || status === "soon"} onClick={() => onBuy(item)}>
            {/* Lu « Acheter Arcade pour 550 XP ». */}
            <span className="relative whitespace-nowrap">Acheter <span className="sr-only">{item.name} pour</span><span aria-hidden="true">·</span> {number.format(price)}{"\u00a0"}XP</span>
          </Button>)}
    </div>
  );
}
