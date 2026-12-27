"use client";

import { useState } from "react";
import { createSession } from "@/app/sessions/actions/session-lifecycle";
import { CreationForm } from "@/components/CreationForm";
import type { NotifyRecipientCandidate, NotifyTagOption } from "@/components/NotifyRecipientsField";
import { SessionCreateFields } from "@/components/sessions/SessionCreateFields";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import type { DraftChoice, SessionDraft } from "@/lib/assistant/parse";

export interface AssistantFormData {
  games: { id: string; name: string }[];
  potes: NotifyRecipientCandidate[];
  tagOptions: NotifyTagOption[];
  teamOptions: { id: string; name: string; memberIds: string[] }[];
  minDate: string;
  visibilityEnabled: boolean;
}

/** D'abord les doutes, un par un ; ensuite le formulaire de création habituel, prérempli et modifiable. Seul son bouton crée la soirée. */
export function AssistantDraft({ draft, form: { games, potes, tagOptions, teamOptions, minDate, visibilityEnabled } }: { draft: SessionDraft; form: AssistantFormData }) {
  const [step, setStep] = useState(0);
  const [found, setFound] = useState({ gameId: draft.gameId, date: draft.date, time: draft.time, guestIds: draft.guestIds });
  const question = draft.questions[step];

  function choose(choice: DraftChoice) {
    setFound((current) => ({
      gameId: choice.gameId ?? current.gameId,
      date: choice.date ?? current.date,
      time: choice.time ?? current.time,
      guestIds: choice.guestId ? [...new Set([...current.guestIds, choice.guestId])] : current.guestIds,
    }));
    setStep(step + 1);
  }

  const notes = draft.notes.length > 0 && <ul className="v6-notes my-3 flex flex-col gap-1">{draft.notes.map((note) => <li key={note}>{note}</li>)}</ul>;
  if (question) return (
    <div className="gn-card v6-card">
      {notes}
      <h2 className="v6-question" aria-live="polite">{question.text}</h2>
      <ul className="v6-choices mt-3 flex flex-wrap gap-2">
        {question.choices.map((choice) => {
          const guest = choice.guestId && potes.find(({ id }) => id === choice.guestId);
          return <li key={choice.guestId ?? choice.gameId ?? choice.label}><button type="button" className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3" onClick={() => choose(choice)}>{guest && <Avatar src={guest.discordAvatar} alt={guest.discordName} size={28} />}{choice.label}</button></li>;
        })}
        <li><button type="button" className="v6-skip min-h-11 rounded-lg border border-border px-3 text-muted" onClick={() => setStep(step + 1)}>{question.choices.length ? "Autre chose" : "Continuer"}</button></li>
      </ul>
    </div>
  );

  return (
    <div className="gn-card v6-card">
      <p className="v6-muted">Vérifie et corrige. La soirée est créée seulement quand tu appuies sur « Créer la soirée », et les personnes cochées sont alors invitées.</p>
      {notes}
      <CreationForm action={createSession} className="v6-draft flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-xs text-muted">
          Jeu proposé au vote
          <select name="gameId" defaultValue={found.gameId ?? ""} className="rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground">
            <option value="">On choisira ensemble</option>
            {games.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <SessionCreateFields teamOptions={teamOptions} visibilityEnabled={visibilityEnabled} preselectedGame={null} potes={potes} tagOptions={tagOptions} minDate={minDate} prefillDate={found.date ?? undefined} prefillTime={found.time ?? undefined} initialGuestIds={found.guestIds} />
        <Button type="submit" variant="primary" fullWidthOnMobile>Créer la soirée</Button>
      </CreationForm>
    </div>
  );
}
