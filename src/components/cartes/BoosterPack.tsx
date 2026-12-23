"use client";

import { useEffect, useRef, type PointerEvent } from "react";
import { BoosterPackArt } from "./TowerArt";
import styles from "./BoosterRoom.module.css";

interface Drag {
  id: number;
  x: number;
  y: number;
  width: number;
  part: number;
}

const clamp = (value: number) => Math.max(0, Math.min(value, 1));

/** Sachet : un clic l'ouvre, un glissé horizontal le déchire. Le défilement vertical reste celui de la page. */
export function BoosterPack({ disabled, pending, onOpen }: { disabled: boolean; pending: boolean; onOpen: (torn: boolean) => void }) {
  const drag = useRef<Drag | null>(null);
  const suppressClickUntil = useRef(0);
  const button = useRef<HTMLButtonElement>(null);
  const peel = useRef<HTMLSpanElement>(null);
  const cut = useRef<HTMLSpanElement>(null);

  function reset() {
    peel.current?.removeAttribute("style");
    cut.current?.removeAttribute("style");
  }
  // Déchiré, le sachet le reste pendant l'attente du serveur.
  useEffect(() => {
    if (!pending) reset();
  }, [pending]);

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (disabled || drag.current || event.button !== 0 || !event.isPrimary) return;
    const width = Math.max(1, event.currentTarget.getBoundingClientRect().width);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, width, part: 0 };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.currentTarget.classList.add(styles.dragging);
  }

  function onPointerMove(event: PointerEvent) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    const dx = event.clientX - active.x;
    if (active.part === 0 && Math.abs(event.clientY - active.y) > Math.abs(dx)) return;
    active.part = clamp(Math.abs(dx) / (active.width * 0.46));
    const side = Math.sign(dx) * active.part;
    if (peel.current) peel.current.style.transform = `translate(${side * 18}%, ${-active.part * 9}%) rotate(${side * 5}deg)`;
    if (cut.current) {
      cut.current.style.width = `${active.part * 100}%`;
      cut.current.style.left = dx < 0 ? `${(1 - active.part) * 100}%` : "0";
    }
  }

  function release(event: PointerEvent) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    drag.current = null;
    button.current?.classList.remove(styles.dragging);
    const ended = event.type === "pointerup";
    const dx = Math.abs(event.clientX - active.x);
    // Un glissé n'est pas un clic : le `click` qui suit le relâchement est ignoré.
    suppressClickUntil.current = !ended || active.part > 0.08 || dx > 6 ? performance.now() + 360 : 0;
    if (ended && (active.part >= 0.93 || (dx > active.width * 0.43 && dx > Math.abs(event.clientY - active.y)))) onOpen(true);
    else reset();
  }

  return (
    <button
      ref={button}
      type="button"
      className={styles.pack}
      disabled={disabled}
      aria-label="Déchirer le sachet"
      onClick={() => { if (performance.now() >= suppressClickUntil.current) onOpen(false); }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <BoosterPackArt className={styles.packBody} />
      <span ref={peel} className={styles.peel}><BoosterPackArt /></span>
      <span ref={cut} className={styles.cut} />
    </button>
  );
}
