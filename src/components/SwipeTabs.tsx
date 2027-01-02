"use client";

import { useEffect, useRef } from "react";

/**
 * Passage d'un onglet à l'autre en glissant le doigt sur le contenu (téléphone).
 *
 * Le geste n'appelle jamais `preventDefault` : le défilement vertical de la page reste au navigateur.
 * Un geste n'est retenu que s'il est franchement horizontal, court, et hors des zones réservées :
 * - bords gauche et droit de l'écran (retour/avance du navigateur, geste de l'iPhone) ;
 * - barres de navigation, en-têtes, pieds de page, dialogues et champs de saisie ;
 * - toute zone qui défile déjà horizontalement (`overflow-x` défilable ou `touch-action` horizontal) ;
 * - tout élément marqué `data-swipe-ignore`.
 *
 * Quand plusieurs barres d'onglets sont visibles (onglets de section + onglets de la page), la plus
 * proche du contenu (priorité la plus haute) gagne : `SectionTabs` = 0, barres de page = 1, onglets
 * internes d'un écran = 2. Au bout de cette barre, le geste passe à la barre du niveau au-dessus (page voisine).
 */

export const SWIPE_EDGE_PX = 32;
export const SWIPE_MIN_DISTANCE_PX = 60;
export const SWIPE_MAX_DURATION_MS = 900;
const VERTICAL_LOCK_PX = 24;

type SwipeEntry = {
  priority: number;
  order: number;
  onPrevious?: () => void;
  onNext?: () => void;
};

let entries: SwipeEntry[] = [];
let order = 0;
let removeListeners: (() => void) | null = null;

/** Direction d'un geste horizontal : 1 = onglet suivant (doigt vers la gauche), -1 = précédent, null = rien. */
export function swipeDirection(dx: number, dy: number, elapsedMs: number): 1 | -1 | null {
  if (elapsedMs > SWIPE_MAX_DURATION_MS) return null;
  if (Math.abs(dx) < SWIPE_MIN_DISTANCE_PX) return null;
  if (Math.abs(dx) < Math.abs(dy) * 1.5) return null;
  return dx < 0 ? 1 : -1;
}

function startsAtEdge(clientX: number, width: number): boolean {
  return clientX <= SWIPE_EDGE_PX || clientX >= width - SWIPE_EDGE_PX;
}

function isHorizontalScroller(element: Element): boolean {
  for (let node: Element | null = element; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.touchAction === "pan-x" || style.touchAction === "pan-y" || style.touchAction === "none") return true;
    if ((style.overflowX === "auto" || style.overflowX === "scroll") && node.scrollWidth > node.clientWidth + 1) return true;
  }
  return false;
}

/** Zone où le geste appartient déjà à autre chose (défilement latéral, navigation, saisie, dialogue). */
export function isIgnoredSwipeTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select, [contenteditable="true"], [data-swipe-ignore]')) return true;
  if (target.closest('nav, header, footer, aside, [role="dialog"], dialog, [role="navigation"], [aria-modal="true"]')) return true;
  return isHorizontalScroller(target);
}

function attachGlobalListeners() {
  if (removeListeners || typeof window === "undefined") return;
  let start: { id: number; x: number; y: number; time: number } | null = null;

  const onStart = (event: TouchEvent) => {
    start = null;
    if (entries.length === 0 || event.touches.length !== 1) return;
    if (typeof window.matchMedia === "function" && !window.matchMedia("(pointer: coarse)").matches) return;
    const touch = event.touches[0];
    if (startsAtEdge(touch.clientX, window.innerWidth)) return;
    if (isIgnoredSwipeTarget(event.target)) return;
    start = { id: touch.identifier, x: touch.clientX, y: touch.clientY, time: performance.now() };
  };

  const onMove = (event: TouchEvent) => {
    if (!start) return;
    const touch = Array.from(event.touches).find((candidate) => candidate.identifier === start!.id);
    if (!touch) { start = null; return; }
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    // Le doigt part à la verticale : c'est le défilement de la page, on laisse faire et on abandonne.
    if (Math.abs(dy) > VERTICAL_LOCK_PX && Math.abs(dy) > Math.abs(dx)) start = null;
  };

  const onEnd = (event: TouchEvent) => {
    const gesture = start;
    start = null;
    if (!gesture) return;
    const touch = Array.from(event.changedTouches).find((candidate) => candidate.identifier === gesture.id);
    if (!touch) return;
    const direction = swipeDirection(touch.clientX - gesture.x, touch.clientY - gesture.y, performance.now() - gesture.time);
    if (!direction) return;
    // La barre la plus proche du contenu d’abord ; au bout de ses onglets, la suivante prend le relais.
    const key = direction > 0 ? "onNext" : "onPrevious";
    [...entries].sort((a, b) => b.priority - a.priority || b.order - a.order).find((entry) => entry[key])?.[key]?.();
  };

  const onCancel = () => { start = null; };

  window.addEventListener("touchstart", onStart, { passive: true });
  window.addEventListener("touchmove", onMove, { passive: true });
  window.addEventListener("touchend", onEnd, { passive: true });
  window.addEventListener("touchcancel", onCancel, { passive: true });
  removeListeners = () => {
    window.removeEventListener("touchstart", onStart);
    window.removeEventListener("touchmove", onMove);
    window.removeEventListener("touchend", onEnd);
    window.removeEventListener("touchcancel", onCancel);
  };
}

function register(entry: SwipeEntry): () => void {
  entries.push(entry);
  attachGlobalListeners();
  return () => {
    entries = entries.filter((candidate) => candidate !== entry);
    if (entries.length === 0) {
      removeListeners?.();
      removeListeners = null;
    }
  };
}

/** Active le glissement sur les onglets fournis. Au bord de la liste, la barre laisse le geste à celle du dessus. */
export function useSwipeTabs({
  onPrevious,
  onNext,
  priority = 1,
}: {
  onPrevious?: () => void;
  onNext?: () => void;
  priority?: number;
}) {
  const latest = useRef({ onPrevious, onNext });
  useEffect(() => {
    latest.current = { onPrevious, onNext };
  });
  const hasPrevious = Boolean(onPrevious);
  const hasNext = Boolean(onNext);

  useEffect(() => {
    if (!hasPrevious && !hasNext) return;
    const entry: SwipeEntry = {
      priority,
      order: ++order,
      onPrevious: hasPrevious ? () => latest.current.onPrevious?.() : undefined,
      onNext: hasNext ? () => latest.current.onNext?.() : undefined,
    };
    return register(entry);
  }, [priority, hasPrevious, hasNext]);
}

/** Clique le lien de l'onglet cible dans sa barre : Next garde sa navigation client et son défilement. */
function clickTabLink(bar: string, href: string) {
  for (const link of document.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    if (link.getAttribute("href") !== href) continue;
    if (link.closest("[data-swipe-tabs]")?.getAttribute("data-swipe-tabs") === bar) {
      link.click();
      return;
    }
  }
}

/** Barre d'onglets dont les cibles sont des liens (routes ou paramètres d'adresse). */
export function SwipeTabs({
  bar,
  hrefs,
  activeIndex,
  priority = 1,
}: {
  /** Valeur de `data-swipe-tabs` posée sur la barre d'onglets. */
  bar: string;
  hrefs: readonly string[];
  activeIndex: number;
  priority?: number;
}) {
  const previous = activeIndex > 0 ? hrefs[activeIndex - 1] : undefined;
  const next = activeIndex >= 0 && activeIndex < hrefs.length - 1 ? hrefs[activeIndex + 1] : undefined;
  useSwipeTabs({
    priority,
    onPrevious: previous ? () => clickTabLink(bar, previous) : undefined,
    onNext: next ? () => clickTabLink(bar, next) : undefined,
  });
  return null;
}
