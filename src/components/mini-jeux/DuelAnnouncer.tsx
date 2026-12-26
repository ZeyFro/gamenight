"use client";

import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";

interface Announcer {
  /** Au prochain affichage venu du serveur, met le focus sur ce duel et annonce son nouvel état. */
  watch(duelId: string): void;
  say(message: string, focusId: string): void;
}

const Context = createContext<Announcer>({ watch: () => {}, say: () => {} });
export const useDuelAnnouncer = () => useContext(Context);

/** Reste en place pendant qu'un duel change de liste : sans lui, le focus retombe sur la page et rien n'est annoncé. */
export function DuelAnnouncer({ children }: { children: ReactNode }) {
  const live = useRef<HTMLParagraphElement>(null);
  const waiting = useRef<string | null>(null);
  const announcer = useMemo<Announcer>(() => ({
    watch: (duelId) => { waiting.current = duelId; },
    say: (message, focusId) => {
      if (live.current) live.current.textContent = message;
      document.getElementById(focusId)?.focus();
    },
  }), []);

  useEffect(() => {
    const id = waiting.current;
    if (!id) return;
    const heading = document.getElementById(`duel-${id}`);
    if (heading?.dataset.state === "choose") return;
    waiting.current = null;
    announcer.say(heading ? (heading.dataset.announce ?? "") : "Duel annulé.", heading ? heading.id : "duels-en-cours");
  });

  return (
    <Context.Provider value={announcer}>
      <div className="flex flex-col gap-6">
        <p ref={live} role="status" className="sr-only" />
        {children}
      </div>
    </Context.Provider>
  );
}
