"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

const MINUTE_MS = 60_000;

function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 10_000);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onChange);
  };
}

export function formatRemaining(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}\u00a0min`;
  return rest === 0 ? `${hours}\u00a0h` : `${hours}\u00a0h\u00a0${String(rest).padStart(2, "0")}`;
}

/** « dans 3 h 05 », à la minute près. Vide au rendu serveur (l'heure du navigateur fait foi). À zéro, relit la page. */
export function ResetCountdown({ resetsAt }: { resetsAt: Date }) {
  const router = useRouter();
  const target = resetsAt.getTime();
  const minutes = useSyncExternalStore(subscribe, () => Math.max(0, Math.ceil((target - Date.now()) / MINUTE_MS)), () => null);
  const over = minutes === 0;
  useEffect(() => {
    if (over) router.refresh();
  }, [over, router]);
  if (minutes === null || over) return null;
  return <> (dans {formatRemaining(minutes)})</>;
}
