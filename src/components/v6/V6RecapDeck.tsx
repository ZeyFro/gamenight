"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { isRecapMotionEnabled, setRecapMotionEnabled, subscribeRecapMotion } from "@/lib/year-recap/motion-preference";

export interface RecapSlide { id: string; label: string; content: ReactNode }

const Arrow = ({ back = false }: { back?: boolean }) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={back ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} /></svg>;

/** Le bilan carte par carte : glisser au doigt (défilement natif), flèches du clavier ou boutons. Sans animation, tout reste lisible. */
export function V6RecapDeck({ title, slides, share }: { title: string; slides: RecapSlide[]; share: string }) {
  const motion = useSyncExternalStore(subscribeRecapMotion, isRecapMotionEnabled, () => false);
  const [index, setIndex] = useState(0);
  const [copy, setCopy] = useState<"idle" | "done" | "failed">("idle");
  const track = useRef<HTMLDivElement>(null);
  /** Carte visée : deux appuis rapides avancent de deux cartes, même pendant le défilement. */
  const target = useRef(0);
  const last = slides.length - 1;

  useEffect(() => {
    const node = track.current;
    if (!node) return;
    let settle: ReturnType<typeof setTimeout>;
    const onScroll = () => {
      const shown = Math.min(last, Math.max(0, Math.round(node.scrollLeft / node.clientWidth)));
      setIndex(shown);
      clearTimeout(settle);
      settle = setTimeout(() => { target.current = shown; }, 160);
    };
    node.addEventListener("scroll", onScroll, { passive: true });
    return () => { node.removeEventListener("scroll", onScroll); clearTimeout(settle); };
  }, [last]);

  const go = (next: number) => {
    const node = track.current;
    if (!node) return;
    target.current = Math.min(last, Math.max(0, next));
    node.scrollTo({ left: target.current * node.clientWidth, behavior: motion ? "smooth" : "auto" });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // Maj sélectionne du texte, et le résumé à copier garde ses propres flèches.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target instanceof HTMLTextAreaElement) return;
    const next = { ArrowRight: target.current + 1, ArrowLeft: target.current - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    go(next);
  };
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(share);
      setCopy("done");
    } catch {
      setCopy("failed"); // Presse-papiers refusé : le texte s'affiche, à copier à la main.
    }
  };

  return (
    <section className="v6-bilan-deck" aria-roledescription="carrousel" aria-label={title} data-motion={motion ? "on" : "off"} onKeyDown={onKeyDown}>
      <div className="v6-bilan-steps" aria-hidden="true">{slides.map((slide, i) => <i key={slide.id} data-done={i <= index} />)}</div>
      <div ref={track} className="v6-bilan-track" tabIndex={0} role="group" aria-label="Cartes du bilan, à faire défiler avec les flèches gauche et droite">
        {slides.map((slide, i) => (
          <article key={slide.id} className="v6-bilan-slide" data-tone={slide.id} data-on={i === index} aria-label={`${slide.label}, carte ${i + 1} sur ${slides.length}`}>
            {slide.content}
          </article>
        ))}
      </div>
      <div className="v6-bilan-controls">
        <button type="button" className="v6-bilan-arrow" aria-label="Carte précédente" aria-disabled={index === 0} onClick={() => go(target.current - 1)}><Arrow back /></button>
        <p role="status"><b>{index + 1} / {slides.length}</b> {slides[index].label}</p>
        <button type="button" className="v6-bilan-arrow" aria-label="Carte suivante" aria-disabled={index === last} onClick={() => go(target.current + 1)}><Arrow /></button>
      </div>
      <div className="v6-bilan-tools">
        <Button type="button" onClick={onCopy}>Copier le résumé</Button>
        <button type="button" className="v6-bilan-motion" onClick={() => setRecapMotionEnabled(!motion)}>{motion ? "Couper les animations" : "Activer les animations"}</button>
        <p role="status" className="v6-hint">{copy === "done" ? "Résumé copié. Rien n’est envoyé : colle-le où tu veux." : copy === "failed" ? "Copie refusée par ton navigateur. Sélectionne le texte ci-dessous." : ""}</p>
      </div>
      {copy === "failed" && <textarea className="v6-bilan-text" aria-label="Résumé à copier" readOnly rows={8} value={share} onFocus={(event) => event.currentTarget.select()} />}
    </section>
  );
}
