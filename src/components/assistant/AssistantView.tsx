"use client";

import "./v6-assistant.css";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { askAssistantAction } from "@/app/assistant/actions";
import { Button, ButtonLink } from "@/components/ui/Button";
import type { SessionDraft } from "@/lib/assistant/parse";
import type { AssistantReply } from "@/lib/assistant/service";
import { ASSISTANT_MAX_LENGTH, ASSISTANT_PREFILL_KEY } from "@/lib/assistant/text";
import { AssistantDraft, type AssistantFormData } from "./AssistantDraft";

const EXAMPLES = ["À quoi on joue ce soir ?", "Soirée vendredi 21h", "Comment ajouter mes jeux ?"];
const OFFLINE: AssistantReply = { kind: "error", message: "Je n’ai pas pu répondre. Vérifie ta connexion et réessaie." };

export function AssistantView({ initialDraft, initialError, form }: { initialDraft: SessionDraft | null; initialError: string | null; form: AssistantFormData }) {
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<{ id: number; reply: AssistantReply | null }>({
    id: 0, reply: initialError ? { kind: "error", message: initialError } : initialDraft && { kind: "session", draft: initialDraft, game: null, guests: [] },
  });
  const [pending, startTransition] = useTransition();
  const result = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // Demande tapée sur l'accueil : le champ est rempli et prend le focus, mais rien n'est envoyé.
  useEffect(() => {
    const saved = sessionStorage.getItem(ASSISTANT_PREFILL_KEY);
    if (!saved) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- `sessionStorage` n'existe pas au rendu serveur.
    setText(saved.slice(0, ASSISTANT_MAX_LENGTH));
    input.current?.focus();
    // Effacée après coup seulement : le fondu entre deux pages monte la nouvelle page deux fois, et la seconde doit encore la lire.
    const forget = setTimeout(() => sessionStorage.removeItem(ASSISTANT_PREFILL_KEY), 1000);
    return () => clearTimeout(forget);
  }, []);

  // Une nouvelle réponse reçoit le focus : le clavier et le lecteur d'écran continuent là où il se passe quelque chose.
  useEffect(() => { if (answer.id) result.current?.focus(); }, [answer.id]);

  function ask(question: string) {
    if (pending) return;
    setText(question);
    startTransition(async () => {
      let reply: AssistantReply;
      try {
        reply = await askAssistantAction(question);
      } catch {
        reply = OFFLINE;
      }
      // Identifiant unique : il suit le lien « Préparer une soirée », qui doit changer l'adresse même après un premier clic.
      setAnswer({ id: Date.now(), reply });
    });
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    ask(text);
  }

  const { reply } = answer;
  return (
    <div className="v6-page v6-assistant mx-auto w-full max-w-3xl px-4 py-8">
      <header className="v6-title"><div>
        <h1>Assistant</h1>
        <p>Demande un jeu, une soirée ou de l’aide. Rien n’est créé sans ta confirmation.</p>
      </div></header>

      <section className="gn-card v6-card" aria-label="Ta demande">
        <form onSubmit={submit} className="v6-ask flex flex-col gap-2">
          <label htmlFor="assistant-text">Que veux-tu faire ?</label>
          <div className="v6-ask-row flex flex-wrap gap-2">
            <input ref={input} id="assistant-text" className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-base" type="text" value={text} onChange={(event) => setText(event.target.value)} maxLength={ASSISTANT_MAX_LENGTH} required autoComplete="off" enterKeyHint="send" placeholder="Soirée Valheim vendredi 21h avec Paul" />
            <Button type="submit" variant="primary" disabled={pending}>{pending ? "Je regarde…" : "Demander"}</Button>
          </div>
        </form>
        <Ideas ideas={EXAMPLES} disabled={pending} onPick={ask} />
      </section>

      <p role="status" className="sr-only">{pending ? "Je regarde…" : ""}</p>
      {reply && (
        <section ref={result} tabIndex={-1} className="v6-answer mt-6" aria-label="Réponse" aria-busy={pending} key={answer.id}>
          {reply.kind === "session" ? <AssistantDraft draft={reply.draft} form={form} /> : <div className="gn-card v6-card"><Reply reply={reply} id={answer.id} disabled={pending} onPick={ask} /></div>}
        </section>
      )}
    </div>
  );
}

function Ideas({ ideas, disabled, onPick }: { ideas: string[]; disabled: boolean; onPick: (idea: string) => void }) {
  if (!ideas.length) return null;
  return <ul className="v6-ideas mt-3 flex flex-wrap gap-2">{ideas.map((idea) => <li key={idea}><button type="button" className="min-h-11 rounded-lg border border-border px-3 text-left" disabled={disabled} onClick={() => onPick(idea)}>{idea}</button></li>)}</ul>;
}

function Reply({ reply, id: answerId, disabled, onPick }: { id: number; reply: Exclude<AssistantReply, { kind: "session" }>; disabled: boolean; onPick: (idea: string) => void }) {
  if (reply.kind === "error") return <p role="alert">{reply.message}</p>;
  if (reply.kind === "unknown") return <>
    <p>Je n’ai pas compris. Je sais proposer un jeu, préparer une soirée et expliquer GameNight. Essaie une de ces phrases :</p>
    <Ideas ideas={EXAMPLES} disabled={disabled} onPick={onPick} />
  </>;
  if (reply.kind === "help") return <ul className="v6-topics flex flex-col gap-4">{reply.topics.map(({ title, answer, href, link }) => (
    <li key={title}><h2>{title}</h2><p>{answer}</p><ButtonLink href={href} prefetch={false}>{link}</ButtonLink></li>
  ))}</ul>;
  return <>
    <p>{reply.text}</p>
    {reply.games.length > 0 && <ul className="v6-picks mt-3 flex flex-col gap-3">{reply.games.map(({ id, name, hint, prepareHref, nowHref }) => (
      <li key={id}>
        <div><b>{name}</b>{hint && <small>{hint}</small>}</div>
        <div>
          <ButtonLink href={`${prepareHref}&n=${answerId}`} prefetch={false} variant="primary" size="sm" aria-label={`Préparer une soirée ${name}`}>Préparer une soirée</ButtonLink>
          <ButtonLink href={nowHref} prefetch={false} size="sm" aria-label={`Jouer maintenant à ${name}`}>Jouer maintenant</ButtonLink>
        </div>
      </li>
    ))}</ul>}
    <Ideas ideas={reply.ideas} disabled={disabled} onPick={onPick} />
    {!reply.games.length && <div className="v6-row"><ButtonLink href="/bibliotheque/suggestions" prefetch={false}>Choisir les joueurs</ButtonLink><ButtonLink href="/roulette" prefetch={false}>Tirer un jeu au hasard</ButtonLink></div>}
  </>;
}
