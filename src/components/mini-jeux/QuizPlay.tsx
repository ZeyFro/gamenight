"use client";

import { useEffect, useRef, useState } from "react";
import { answerQuizAction } from "@/app/mini-jeux/actions";
import { useCardAction } from "@/components/cartes/use-card-action";

const choiceClass = "min-h-11 w-full rounded-xl border-2 border-border bg-surface px-4 py-3 text-left text-sm font-medium text-foreground hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";

interface Props {
  day: string;
  total: number;
  answeredCount: number;
  score: number;
  /** Dernière question répondue et sa correction. */
  last: { question: string; correction: string } | null;
  current: { position: number; text: string; options: string[] } | null;
}

/**
 * La question en cours (un clic l'envoie, définitivement) puis le score. Le composant reste en place d'une question à l'autre : le focus
 * revient sur le titre et la correction est annoncée.
 */
export function QuizPlay({ day, total, answeredCount, score, last, current }: Props) {
  const { busy, error, run } = useCardAction();
  const heading = useRef<HTMLHeadingElement>(null);
  const [start] = useState(answeredCount);
  const fresh = answeredCount > start;
  useEffect(() => {
    if (fresh) heading.current?.focus();
  }, [fresh, answeredCount]);

  async function answer(choice: number) {
    if (!(await run(() => answerQuizAction(day, answeredCount, choice)))) heading.current?.focus();
  }

  return (
    <section aria-labelledby="quiz-question" aria-busy={busy} className={current ? "flex flex-col gap-3" : "rounded-xl border-2 border-border bg-surface p-6"}>
      {current && <p className="text-sm text-muted">Question {current.position + 1} sur {total} · une seule réponse possible</p>}
      <h2 id="quiz-question" ref={heading} tabIndex={-1} className="text-lg font-semibold text-foreground">
        {current ? current.text : `Fini : ${score} sur ${total}`}
      </h2>
      {current ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {current.options.map((option, choice) => (
            <li key={option}>
              <button type="button" disabled={busy} className={choiceClass} onClick={() => answer(choice)}>{option}</button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-muted">Un nouveau quiz arrive à minuit (heure de Paris).</p>
      )}
      <div role="status" className={`text-sm text-muted ${fresh && last && !busy ? "mt-3 rounded-xl border border-dashed border-border p-4" : ""}`}>
        {busy ? "Envoi…" : fresh && last && <><p>Question précédente : {last.question}</p><p className="mt-1">{last.correction}</p></>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
