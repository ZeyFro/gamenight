import { notFound, redirect } from "next/navigation";
import { MiniGamesFrame } from "@/components/mini-jeux/MiniGamesFrame";
import { QuizQuestionForm } from "@/components/mini-jeux/QuizQuestionForm";
import { Card } from "@/components/ui/Card";
import { pageMetadata } from "@/lib/page-title";
import { plural } from "@/lib/plural";
import { getQuizScreen } from "../reads";

export const metadata = pageMetadata("Quiz du jour");

export default async function QuizPage() {
  const screen = await getQuizScreen();
  if (screen.state === "disabled") notFound();
  if (screen.state !== "ok") redirect("/");
  const { day, total, answered, current, ranking } = screen;
  const score = answered.filter((a) => a.choice === a.correctChoice).length;

  return (
    <MiniGamesFrame title="Quiz du jour" back>
      {current ? (
        <QuizQuestionForm key={`${day}:${current.position}`} day={day} total={total} {...current} />
      ) : (
        <Card>
          <h2 className="text-lg font-semibold text-foreground">Fini : {score} sur {total}</h2>
          <p className="mt-1 text-sm text-muted">Un nouveau quiz arrive à minuit (heure de Paris).</p>
        </Card>
      )}

      {answered.length > 0 && (
        <section aria-labelledby="quiz-reponses" className="flex flex-col gap-3">
          <h2 id="quiz-reponses" className="font-semibold text-foreground">Tes réponses</h2>
          <ol className="flex flex-col gap-2">
            {answered.map((a) => (
              <li key={a.text} className="rounded-xl border border-border bg-surface p-4 text-sm">
                <p className="font-medium text-foreground">{a.text}</p>
                <p className="mt-1 text-muted">
                  <span aria-hidden="true">{a.choice === a.correctChoice ? "✓ " : "✗ "}</span>
                  {a.choice === a.correctChoice ? `Bonne réponse : ${a.options[a.choice]}` : `Raté : tu as dit « ${a.options[a.choice]} », c'était « ${a.options[a.correctChoice]} ».`}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-labelledby="quiz-classement" className="flex flex-col gap-3">
        <h2 id="quiz-classement" className="font-semibold text-foreground">Scores du jour</h2>
        {ranking.length === 0 ? (
          <p className="text-sm text-muted">Personne n&apos;a encore fini le quiz d&apos;aujourd&apos;hui.</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {ranking.map((player) => (
              <li key={player.id} className={`flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm ${player.me ? "font-semibold" : ""}`}>
                <span className="min-w-0 truncate text-foreground">{player.name}</span>
                <span className="shrink-0 text-muted">{player.score} {plural(player.score, "bonne réponse", "bonnes réponses")}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </MiniGamesFrame>
  );
}
