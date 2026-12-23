"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatCountdown } from "@/components/shop/countdown";

/** Temps restant, compté depuis la durée donnée par le serveur (l'horloge de l'appareil peut être fausse). À zéro, la page se recharge. */
export function Countdown({ msRemaining }: { msRemaining: number }) {
  const router = useRouter();
  const [left, setLeft] = useState(msRemaining);
  useEffect(() => {
    const end = performance.now() + msRemaining;
    const timer = setInterval(() => {
      const next = end - performance.now();
      setLeft(Math.max(0, next));
      if (next <= 0) {
        clearInterval(timer);
        router.refresh();
      }
    }, 15_000);
    return () => clearInterval(timer);
  }, [msRemaining, router]);
  return <span className="gn-pill" suppressHydrationWarning>Encore {formatCountdown(left)}</span>;
}
