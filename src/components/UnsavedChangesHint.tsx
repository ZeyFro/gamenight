"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Indication à côté du bouton « Enregistrer » d'un formulaire : « Modifications non enregistrées » dès qu'un champ
 * du formulaire parent change, sinon la confirmation du dernier enregistrement (`savedMessage`) s'il y en a une.
 */
export function UnsavedChangesHint({ savedMessage }: { savedMessage?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const markDirty = () => setDirty(true);
    form.addEventListener("change", markDirty);
    form.addEventListener("input", markDirty);
    return () => {
      form.removeEventListener("change", markDirty);
      form.removeEventListener("input", markDirty);
    };
  }, []);

  const text = dirty ? "Modifications non enregistrées" : savedMessage ?? "";
  return (
    <span ref={ref} role="status" aria-live="polite" className={dirty ? "text-sm font-medium text-warning" : "text-sm text-muted"}>
      {text}
    </span>
  );
}
