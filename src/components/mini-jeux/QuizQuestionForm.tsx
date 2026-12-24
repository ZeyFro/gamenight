"use client";

import { useCardAction } from "@/components/cartes/use-card-action";
import { answerQuizAction } from "@/app/mini-jeux/actions";

const choiceClass = "min-h-11 w-full rounded-xl border-2 border-border bg-surface px-4 py-3 text-left text-sm font-medium text-foreground hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";

/** La question en cours : un clic sur une réponse l'envoie, définitivement. */
export function QuizQuestionForm({ day, position, total, text, options }: { day: string; position: number; total: number; text: string; options: string[] }) {
  const { busy, error, run } = useCardAction();
  return (
    <section aria-labelledby="quiz-question" aria-busy={busy} className="flex flex-col gap-3">
      <p className="text-sm text-muted">Question {position + 1} sur {total} · une seule réponse possible</p>
      <h2 id="quiz-question" className="text-lg font-semibold text-foreground">{text}</h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {options.map((option, choice) => (
          <li key={option}>
            <button type="button" disabled={busy} className={choiceClass} onClick={() => run(() => answerQuizAction(day, position, choice))}>{option}</button>
          </li>
        ))}
      </ul>
      <p role="status" className="text-sm text-muted">{busy ? "Envoi…" : ""}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
