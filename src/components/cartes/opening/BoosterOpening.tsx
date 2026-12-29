"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type TouchEvent } from "react";
import { flushSync } from "react-dom";
import { TcgCard } from "@/components/cartes/TcgCard";
import { BoosterPackArt } from "@/components/cartes/TowerArt";
import { isMotionReduced } from "@/lib/booster-preferences";
import type { OpenedCard } from "@/lib/tcg/booster-service";
import { rarityLabel, rarityRank, rarityStyle } from "@/lib/tcg/rarity-display";
import { createScene } from "./scene";
import { FRAME_SAMPLES, SLOW_FRAME_MS, SLOW_FRAMES_MAX, SLOW_RELIEF_MS, hintsSlow } from "./slow-device";
import { playOpeningSound } from "./sound";
import { CENTER, OPENING_TOTAL_MS, REVEAL_MS, SPREAD_MS, SUMMIT_ACT_MS, SUMMIT_RANK, arrangeHand, clamp, ease, pickRoute, suspenseMs } from "./timeline";
import styles from "./BoosterOpening.module.css";

export interface BoosterOpeningProps {
  /** Cartes DÉJÀ acquises : l'animation ne fait que les montrer. */
  cards: OpenedCard[];
  boostersLeft: number;
  /** Sachet déjà déchiré au doigt : l'animation part de là. */
  torn: boolean;
  /** Créé dans le geste de l'utilisateur (Safari l'exige) et fermé par l'appelant ; `null` = sons coupés. */
  audio: AudioContext | null;
  shake: boolean;
  /** `BOOSTER_SPECTACLE_ENABLED` : une carte Sommet a son propre acte avant la révélation. */
  spectacle?: boolean;
  /** Animation coupée par le joueur : éventail posé directement. */
  still?: boolean;
  /** Ouverture suivante en attente du serveur. */
  pending: boolean;
  error: string | null;
  onAgain: () => void;
  onClose: () => void;
}

/** `suspense` : aucune carte dans la page, rien ne distingue une rareté d'une autre. `summit` : acte du Sommet, toujours sans carte. `reveal` : les cartes sortent. `ready` : éventail posé. */
type Phase = "suspense" | "summit" | "reveal" | "ready";

const describe = (card: OpenedCard) => `${card.name}, ${rarityLabel(card.rarity)}${card.isNew ? ", nouvelle" : ""}`;

export default function BoosterOpening({ cards, boostersLeft, torn, audio, shake, spectacle = false, still = false, pending, error, onAgain, onClose }: BoosterOpeningProps) {
  const [show] = useState(() => ({
    hand: arrangeHand(cards, (card) => rarityRank(card.rarity), (card) => card.isNew),
    rank: Math.max(...cards.map((card) => rarityRank(card.rarity))),
    route: pickRoute(),
    calm: still || isMotionReduced(),
  }));
  const { hand } = show;
  const [phase, setPhase] = useState<Phase>(show.calm ? "ready" : "suspense");
  const [instant, setInstant] = useState(show.calm);
  const [selected, setSelected] = useState(Math.min(CENTER, hand.length - 1));

  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const rip = useRef<HTMLDivElement>(null);
  const upper = useRef<HTMLDivElement>(null);
  const lower = useRef<HTMLDivElement>(null);
  const caption = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const finish = useRef<HTMLDivElement>(null);
  const skipButton = useRef<HTMLButtonElement>(null);
  const doneButton = useRef<HTMLButtonElement>(null);
  const slots = useRef<(HTMLButtonElement | null)[]>([]);
  const tilt = useRef<HTMLSpanElement>(null);
  const skip = useRef<() => void>(() => undefined);
  const touchX = useRef<number | null>(null);
  const escapeAt = useRef(0);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    skipButton.current?.focus({ preventScroll: true });
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, []);

  // Images chargées en mémoire seulement : rien n'est ajouté à la page avant la révélation.
  useEffect(() => {
    for (const { image } of show.hand) if (image) new Image().src = image;
  }, [show]);

  useEffect(() => {
    if (phase === "ready") doneButton.current?.focus({ preventScroll: true });
  }, [phase]);

  useEffect(() => {
    const { rank, route, calm } = show;
    const act = spectacle && rank === SUMMIT_RANK ? SUMMIT_ACT_MS : 0;
    const total = OPENING_TOTAL_MS[rank] + act;
    const duration = REVEAL_MS[rank];
    const lead = suspenseMs(rank);
    const scene = canvas.current && createScene(canvas.current, rank);
    // Décidé sans regarder la rareté ; ne sert qu'à l'acte du Sommet.
    const reliefMs = spectacle ? (scene?.prepareSummit() ?? 0) : 0;
    let slow = reliefMs > SLOW_RELIEF_MS || hintsSlow(navigator);
    const portrait = window.matchMedia("(max-aspect-ratio: 1/1)");
    let frame = 0;
    let playing = !calm;
    let stopSound: (() => void) | null = null;
    let shaking: Animation | undefined;
    const settle = () => scene?.draw(duration / 1000, 1, 1, true);

    const end = (skipped: boolean) => {
      if (!playing) return;
      playing = false;
      cancelAnimationFrame(frame);
      shaking?.cancel();
      if (skipped) {
        stopSound?.();
        settle();
      }
      flushSync(() => {
        setInstant(skipped);
        setPhase("ready");
      });
      for (const element of [head.current, finish.current, ...slots.current]) {
        element?.style.removeProperty("opacity");
        element?.style.removeProperty("transform");
      }
    };
    skip.current = () => end(true);

    let elapsed = 0;
    let previous = performance.now();
    let revealed = false;
    let acting = false;
    let impact = false;
    let slowFrames = 0;
    let samples = 0;

    const suspense = () => {
      if (!scene || !rip.current || !upper.current || !caption.current) return;
      const { label, lock, turn, out, rise } = scene.intro(elapsed, lead, route);
      if (caption.current.textContent !== label) caption.current.textContent = label;
      caption.current.style.opacity = String(1 - out);
      const t = elapsed * 0.001;
      const spin = Math.sin(t * 3) * 3.2 + turn * 12 - lock * 8;
      const size = 0.87 + ease(elapsed / 480) * 0.13 - 0.14 * rise + 0.025 * Math.cos(t * 7);
      const pack = rip.current.style;
      pack.transform = `perspective(950px) translateY(${(-rise * 5 + lock * 14 + Math.sin(t * 3) * 2) * (1 - out)}%) rotateY(${spin * (1 - out) + out * (torn ? -5 : -14)}deg) rotateZ(${(-6 + ease(elapsed / 520) * 6 - turn * 8) * (1 - out) - 6 * out}deg) scale(${size * (1 - out) + 0.87 * out})`;
      pack.opacity = String(1 - out * 0.34);
      pack.setProperty("--cut", `${torn ? 100 : Math.sin(Math.PI * clamp((elapsed - 680) / 720)) * 84}%`);
      if (torn) {
        const peel = ease(elapsed / 360);
        upper.current.style.transform = `translate(${peel * 32}%, ${-peel * 56}%) rotate(${peel * 29}deg)`;
        upper.current.style.opacity = String(1 - peel);
      }
    };

    const summit = (local: number) => {
      if (!scene || !rip.current || !caption.current) return;
      if (!acting) {
        acting = true;
        if (slow) {
          scene.lighten();
          if (dialog.current) dialog.current.dataset.lite = "";
        }
        rip.current.style.opacity = "0";
        caption.current.textContent = "Le Sommet";
        caption.current.style.opacity = "1";
        flushSync(() => setPhase("summit"));
      }
      scene.summit(local * 0.001, local / act);
    };

    const reveal = (local: number, dt: number) => {
      if (!scene || !rip.current || !upper.current || !lower.current || !caption.current) return;
      if (!revealed) {
        revealed = true;
        caption.current.style.opacity = "0";
        flushSync(() => setPhase("reveal"));
      }
      const k = clamp(local / duration);
      const burst = clamp((k - 0.72) / 0.28);
      const slit = ease(local / 240);
      const tear = torn ? 1 : ease((local - 175) / 335);
      const drop = clamp((k - 0.51) / 0.37);
      const surge = Math.sin(k * Math.PI);
      const lift = ease((local - 188) / Math.min(460, duration * 0.43));
      const pack = rip.current.style;
      pack.transform = `perspective(950px) rotateY(${-14 + slit * 14 + tear * 9}deg) rotateZ(${-6 + slit * 6}deg) scale(${0.87 + 0.16 * slit + 0.07 * surge})`;
      pack.setProperty("--cut", `${torn ? 100 : slit * 100}%`);
      pack.opacity = String((0.66 + 0.34 * slit) * (1 - clamp(drop * 1.35)));
      upper.current.style.transform = `translate(${tear * 32}%, ${-tear * 56}%) rotate(${tear * 29}deg)`;
      upper.current.style.opacity = String(1 - tear * tear);
      lower.current.style.transform = `translateY(${tear * 7 + drop * drop * 103}%) rotate(${-12 * drop * drop}deg)`;
      lower.current.style.opacity = String(1 - drop * drop);
      if (burst > 0.24 && !impact) {
        impact = true;
        if (shake && rank > 0) {
          const x = 1 + rank;
          shaking = stage.current?.animate(
            [0, x, -x, x * 0.55, -x * 0.42, 0].map((v) => ({ transform: `scale(1.025) translate(${v}px, ${v * 0.63}px)` })), 150,
          );
        }
      }
      // La carte du centre sort du sachet, les autres glissent de dessous. Les éléments restent les mêmes pendant tout le plan.
      const deal = clamp((local - duration + duration * 0.13) / (SPREAD_MS + duration * 0.13));
      const land = ease(deal);
      const pulse = Math.sin(burst * Math.PI);
      const compact = portrait.matches;
      slots.current.forEach((slot, j) => {
        if (!slot) return;
        const position = j - Math.min(CENTER, show.hand.length - 1);
        if (position === 0) {
          slot.style.opacity = String(lift);
          slot.style.transform = `perspective(900px) translateY(${(-lift * 25 + drop * 24) * (1 - land)}%) rotateY(${(lift * 18 + pulse * 54) * (1 - land)}deg) rotateZ(${(-lift * 9 + drop * 14) * (1 - land)}deg) scale(${0.8 + 0.2 * land + 0.09 * pulse})`;
        } else if (deal > 0) {
          const distance = Math.abs(position);
          const q = clamp((deal - 0.11 * (distance - 1)) / 0.88);
          const a = ease(q);
          slot.style.opacity = String(clamp(q * 7));
          slot.style.transform = `translate(${position * (compact ? 32 : 77) * a}%, ${distance * (compact ? 7 : 6) * a}%) rotate(${position * (compact ? 12 : 8) * a}deg) scale(${0.71 + (0.29 - distance * (compact ? 0.12 : 0.13)) * a})`;
        }
      });
      if (deal > 0) {
        if (head.current) head.current.style.opacity = String(clamp(deal * 2.6));
        if (finish.current) finish.current.style.opacity = String(clamp((deal - 0.4) * 1.8));
      }
      if (local <= duration || local - dt <= duration) scene.draw(Math.min(local, duration) * 0.001, k, burst, k === 1);
    };

    const step = (now: number) => {
      if (!playing) return;
      const dt = Math.max(0, now - previous);
      previous = now;
      if (!document.hidden) {
        // Une pause du navigateur ne doit jamais avaler la dernière étape.
        elapsed += Math.min(dt, 60);
        if (dt > 0 && elapsed < lead - 600 && samples < FRAME_SAMPLES) {
          samples++;
          if (dt > SLOW_FRAME_MS) slowFrames++;
          if (samples === FRAME_SAMPLES && slowFrames > SLOW_FRAMES_MAX) {
            scene?.resize(0.74);
            slow = true;
          }
        }
        if (elapsed < lead) suspense();
        else if (elapsed < lead + act) summit(elapsed - lead);
        else reveal(elapsed - lead - act, dt);
        if (elapsed >= total) return end(false);
      }
      frame = requestAnimationFrame(step);
    };

    if (calm) settle();
    else if (!scene) frame = requestAnimationFrame(() => end(true)); // Pas de canvas : résultat direct.
    else {
      if (audio) stopSound = playOpeningSound(audio, rank, route, act / 1000);
      step(previous);
    }

    const onResize = () => {
      scene?.resize();
      if (!playing) settle();
    };
    // Onglet masqué : l'image s'arrête, le son attend avec elle.
    const onVisibility = () => {
      if (!audio || audio.state === "closed") return;
      void (document.hidden ? audio.suspend() : audio.resume());
    };
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      playing = false;
      cancelAnimationFrame(frame);
      shaking?.cancel();
      stopSound?.();
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [show, torn, audio, shake, spectacle]);

  const ready = phase === "ready";
  /** Les cartes n'existent dans la page qu'à partir de la révélation. */
  const shown = phase === "reveal" || ready;
  const current = hand[selected];
  const move = (delta: number) => setSelected((index) => (index + delta + hand.length) % hand.length);

  /** Échap : passe l'animation, puis ferme. */
  function escape() {
    escapeAt.current = performance.now();
    if (ready) onClose();
    else skip.current();
  }

  function onKeyDown(event: KeyboardEvent) {
    // Une touche restée enfoncée depuis le bouton d'ouverture ne doit pas déclencher « Passer ».
    if (event.repeat && ["Enter", " ", "Escape"].includes(event.key)) event.preventDefault();
    else if (event.key === "Escape") {
      event.preventDefault();
      escape();
    } else if (event.key === "Tab") {
      // Boucle fermée : sans elle, le navigateur fait sortir le focus vers sa propre barre.
      const stops = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")].filter((button) => button.tabIndex >= 0 && !button.closest("[inert]"));
      const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
      if (!stops.includes(document.activeElement as HTMLButtonElement) || document.activeElement === edge) {
        event.preventDefault();
        (event.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
      }
    } else if (ready && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
      event.preventDefault();
      move(event.key === "ArrowRight" ? 1 : -1);
    }
  }

  function onPointerMove(event: PointerEvent) {
    const card = tilt.current;
    if (!ready || show.calm || !card) return;
    const box = card.getBoundingClientRect();
    const x = clamp((event.clientX - box.left) / box.width);
    const y = clamp((event.clientY - box.top) / box.height);
    card.style.setProperty("--x", `${x * 100}%`);
    card.style.setProperty("--y", `${y * 100}%`);
    card.style.setProperty("--tiltX", `${(y - 0.5) * -17}deg`);
    card.style.setProperty("--tiltY", `${(x - 0.5) * 21}deg`);
  }

  function onTouchEnd(event: TouchEvent) {
    if (touchX.current === null) return;
    const delta = event.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (ready && Math.abs(delta) > 42) move(delta > 0 ? -1 : 1);
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Ouverture du booster"
      data-swipe-ignore=""
      className={styles.show}
      data-phase={phase}
      data-instant={instant || undefined}
      style={phase === "suspense" ? undefined : (rarityStyle(current.rarity) as CSSProperties)}
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        // Bouton retour d'Android, ou navigateur qui double la touche Échap déjà traitée.
        event.preventDefault();
        if (performance.now() - escapeAt.current > 60) escape();
      }}
      onClose={(event) => { if (!event.currentTarget.open) onClose(); }}
      onPointerMove={onPointerMove}
      onTouchStart={(event) => { touchX.current = event.touches[0].clientX; }}
      onTouchEnd={onTouchEnd}
    >
      <div ref={stage} className={styles.stage}>
        <canvas ref={canvas} aria-hidden="true" />
        {shown && (
          <>
            <div ref={head} className={styles.head} aria-hidden="true">
              <small>Carte {selected + 1} / {hand.length}</small>
              <h2>{rarityLabel(current.rarity)}</h2>
            </div>
            <div className={styles.fan} inert={!ready}>
              {hand.map((card, i) => {
                const position = hand.length === 5 ? ((i - selected + 7) % 5) - 2 : i - selected;
                const winner = position === 0;
                return (
                  <button
                    key={i}
                    ref={(element) => { slots.current[i] = element; }}
                    type="button"
                    className={`${styles.slot} ${winner ? styles.winner : ""}`}
                    style={{ ...rarityStyle(card.rarity), "--pos": position, "--dist": Math.abs(position), zIndex: 8 - Math.abs(position) } as CSSProperties}
                    aria-pressed={winner}
                    aria-label={`Carte ${i + 1} sur ${hand.length} : ${describe(card)}`}
                    onClick={() => setSelected(i)}
                  >
                    <span ref={winner ? tilt : undefined} className={styles.face}>
                      <TcgCard size="fill" card={card} isNew={card.isNew} eager />
                      <span className={styles.shine}><span className={styles.glint} /></span>
                    </span>
                  </button>
                );
              })}
            </div>
            <div ref={finish} className={styles.finish} inert={!ready}>
              <div className={styles.dots}>
                {/* Raccourci à la souris ; au clavier, les cartes et les flèches suffisent. */}
                {hand.map((card, i) => (
                  <button key={i} type="button" tabIndex={-1} aria-hidden="true" className={`${styles.dot} ${i === selected ? styles.on : ""}`} style={rarityStyle(card.rarity) as CSSProperties} onClick={() => setSelected(i)} />
                ))}
              </div>
              {error && <p role="alert" className={styles.error}>{error}</p>}
              <div className={styles.buttons}>
                {boostersLeft > 0 && (
                  <button type="button" className={styles.again} disabled={pending} onClick={onAgain}>
                    {pending ? "Ouverture…" : `Ouvrir un autre (${boostersLeft})`}
                  </button>
                )}
                <button ref={doneButton} type="button" className={styles.done} onClick={onClose}>Terminer</button>
              </div>
            </div>
          </>
        )}
        {!ready && (
          <>
            <div ref={rip} className={styles.rip} aria-hidden="true">
              <div ref={upper} className={styles.upper}><BoosterPackArt /></div>
              <div ref={lower} className={styles.lower}><BoosterPackArt /></div>
              <div className={styles.seam} />
            </div>
            <div ref={caption} className={styles.caption} aria-hidden="true" />
          </>
        )}
      </div>
      {!ready && <button ref={skipButton} type="button" className={styles.skip} onClick={() => skip.current()}>Passer <span aria-hidden="true">→</span></button>}
      <p aria-live="polite" className="sr-only">{ready ? `Carte ${selected + 1} sur ${hand.length} : ${describe(current)}.` : phase === "summit" ? "Une carte Sommet arrive." : ""}</p>
    </dialog>
  );
}
