"use client";

import { useRef, useSyncExternalStore, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ASSISTANT_MAX_LENGTH, ASSISTANT_PREFILL_KEY } from "@/lib/assistant/text";

/** Barre « Que veux-tu faire ? » de l'accueil : elle ouvre l'assistant avec le texte rempli, sans rien demander ni créer. */
export function V6AskBar() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  // Faux au rendu serveur : tant que le JavaScript n'est pas là, le bouton est inactif, sinon le navigateur rechargerait l'accueil (#1129).
  const ready = useSyncExternalStore(() => () => {}, () => true, () => false);
  function open(event: FormEvent) {
    event.preventDefault();
    sessionStorage.setItem(ASSISTANT_PREFILL_KEY, input.current!.value);
    router.push("/assistant");
  }
  return (
    <form onSubmit={open} aria-label="Assistant" className="gn-card v6-card v6-askbar">
      <label htmlFor="v6-askbar">Que veux-tu faire ?</label>
      <div>
        <input ref={input} id="v6-askbar" type="text" required maxLength={ASSISTANT_MAX_LENGTH} autoComplete="off" enterKeyHint="go" placeholder="Soirée vendredi 21h" />
        <Button type="submit" variant="primary" disabled={!ready}>Continuer<span className="sr-only"> avec l’assistant</span></Button>
      </div>
    </form>
  );
}
