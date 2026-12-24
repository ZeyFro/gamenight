"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { ChestState } from "@/lib/missions/chest-rules";
import { plural } from "@/lib/plural";
import type { ActionResult } from "@/lib/session-member";
import { ChestArt } from "./ChestArt";
import styles from "./missions.module.css";

export const CHEST_OPENING_MS = 1_500;
const UNREACHABLE = "Le coffre n’a pas répondu. Vérifie ta connexion et réessaie : il ne sera jamais compté deux fois.";

/** `total` vient toujours de la réponse du serveur. */
interface Gain {
  boosters: number;
  total: number;
}
type Step = { name: "idle"; error?: string } | { name: "waiting" } | { name: "opening"; gain: Gain } | { name: "done"; gain: Gain };

const STATE_TEXT: Record<ChestState, string> = { LOCKED: "Verrouillé", CLAIMABLE: "Prêt", CLAIMED: "Ouvert" };

/** Réglage du système, ou effets d'ambiance coupés dans l'application (`MotionBackground`). */
function motionReduced(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.ambientMotion === "off";
}

export function ChestCard({ title, state, hint, action, cardsAvailable, children }: {
  title: string;
  state: ChestState;
  hint: string;
  /** Le coffre du jour ne renvoie pas `credited` : il donne toujours 1 booster. */
  action: () => Promise<ActionResult<{ boosters: number; credited?: number }>>;
  /** `false` : aucun booster ne peut s'ouvrir pour l'instant, le lien n'y invite donc pas. */
  cardsAvailable: boolean;
  children?: ReactNode;
}) {
  const { refresh } = useRouter();
  const titleId = useId();
  const [step, setStep] = useState<Step>({ name: "idle" });
  const locked = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const boostersLink = useRef<HTMLAnchorElement>(null);
  const moveFocus = useRef(false);

  useEffect(() => {
    if (step.name === "opening") {
      const timer = setTimeout(() => {
        moveFocus.current = document.activeElement === button.current;
        setStep({ name: "done", gain: step.gain });
      }, CHEST_OPENING_MS);
      return () => clearTimeout(timer);
    }
    if (step.name === "done" && moveFocus.current) {
      moveFocus.current = false;
      boostersLink.current?.focus();
    }
  }, [step]);

  async function open() {
    if (locked.current) return;
    locked.current = true;
    setStep({ name: "waiting" });
    let result: Awaited<ReturnType<typeof action>>;
    try {
      result = await action();
    } catch (error) {
      console.error("[missions] ouverture du coffre", error);
      locked.current = false;
      setStep({ name: "idle", error: UNREACHABLE });
      return;
    }
    if (!result.ok) {
      locked.current = false;
      setStep({ name: "idle", error: result.error });
      refresh();
      return;
    }
    const gain = { boosters: result.credited ?? 1, total: result.boosters };
    if (motionReduced()) {
      moveFocus.current = document.activeElement === button.current;
      setStep({ name: "done", gain });
    } else {
      setStep({ name: "opening", gain });
    }
  }

  const gain = step.name === "opening" || step.name === "done" ? step.gain : null;
  const done = step.name === "done";
  const opened = done || (step.name === "idle" && state === "CLAIMED");
  const showButton = step.name === "waiting" || step.name === "opening" || (step.name === "idle" && state === "CLAIMABLE");
  const shownState: ChestState = opened ? "CLAIMED" : showButton ? "CLAIMABLE" : "LOCKED";

  return (
    <div className={styles.chest} data-state={shownState} data-step={step.name} role="group" aria-labelledby={titleId}>
      <ChestArt open={opened} opening={step.name === "opening"} boosters={gain?.boosters ?? 0} />
      <div className={styles.chestBody}>
        <div className={styles.chestTitle}>
          <h3 id={titleId}>{title}</h3>
          <span className={styles.chestState}><StateIcon state={shownState} />{STATE_TEXT[shownState]}</span>
        </div>
        <div role="status" className={styles.chestText}>
          {done
            ? <p><strong>+{step.gain.boosters} {plural(step.gain.boosters, "booster")}</strong> Tu en as {step.gain.total} en réserve.</p>
            : step.name === "idle" && step.error ? <p className={styles.error}>{step.error}</p> : null}
        </div>
        {!done && <p className={styles.hint}>{step.name === "idle" ? hint : "Ton coffre s’ouvre…"}</p>}
        {children}
        {showButton && (
          <button ref={button} type="button" onClick={open} aria-disabled={step.name !== "idle"} className={styles.ignite}>
            {step.name === "idle" ? "Ouvrir le coffre" : "Ouverture…"} <span aria-hidden="true">→</span>
          </button>
        )}
        {opened && <Link ref={boostersLink} href="/cartes" className={done ? styles.ignite : styles.quiet}>{cardsAvailable ? "Ouvrir" : "Voir"} mes boosters <span aria-hidden="true">→</span></Link>}
      </div>
    </div>
  );
}

function StateIcon({ state }: { state: ChestState }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {state === "LOCKED" && <path d="M3.5 7.5h9v6h-9zM5.5 7.5V5a2.5 2.5 0 0 1 5 0v2.5" />}
      {state === "CLAIMABLE" && <path d="M8 1.5 9.6 6.4 14.5 8 9.6 9.6 8 14.5 6.4 9.6 1.5 8 6.4 6.4z" fill="currentColor" stroke="none" />}
      {state === "CLAIMED" && <path d="M3 8.5 6.5 12 13 4.5" />}
    </svg>
  );
}
