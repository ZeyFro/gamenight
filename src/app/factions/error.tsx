"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/Button";

export default function FactionsError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error("[factions]", error); }, [error]);
  return (
    <div className="v6-page">
      <header className="v6-title"><h1>Guerre des factions</h1></header>
      <section className="gn-card v6-card v6-empty" role="alert">
        <p>Le classement n’a pas pu être chargé. Tes points ne sont pas perdus.</p>
        <div className="v6-row justify-center"><Button variant="primary" onClick={reset}>Réessayer</Button></div>
      </section>
    </div>
  );
}
