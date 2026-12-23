"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { formatCountdown, minutesLeft } from "./countdown";

const CHECK_MS = 5_000;
/** Laisse au serveur le temps de passer minuit avant de lui redemander les missions. */
const REFRESH_MARGIN_MS = 1_500;

function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, CHECK_MS);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onChange);
  };
}

/** `renderedAt` : heure du rendu serveur, pour que l'hydratation affiche exactement le même texte. Ne change qu'à la minute. */
export function ResetCountdown({ resetsAt, renderedAt }: { resetsAt: number; renderedAt: number }) {
  const current = useCallback(() => minutesLeft(resetsAt, Date.now()), [resetsAt]);
  const atRender = useCallback(() => minutesLeft(resetsAt, renderedAt), [resetsAt, renderedAt]);
  const minutes = useSyncExternalStore(subscribe, current, atRender);
  return <time dateTime={new Date(resetsAt).toISOString()}>{formatCountdown(minutes)}</time>;
}

/** Recharge les données UNE fois par échéance, même si l'horloge de l'appareil est en avance sur celle du serveur. */
export function RefreshAtReset({ resetsAt }: { resetsAt: number }) {
  const { refresh } = useRouter();
  const refreshedFor = useRef<number | null>(null);
  useEffect(() => {
    if (refreshedFor.current === resetsAt) return;
    const timer = setTimeout(() => {
      refreshedFor.current = resetsAt;
      refresh();
    }, Math.max(0, resetsAt - Date.now()) + REFRESH_MARGIN_MS);
    return () => clearTimeout(timer);
  }, [resetsAt, refresh]);
  return null;
}
