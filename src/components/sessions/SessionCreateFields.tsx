"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { GameWarnings } from "@/components/GameWarnings";
import type { GameWarningsData } from "@/lib/game-warnings";
import type { NotifyRecipientCandidate, NotifyTagOption } from "@/components/NotifyRecipientsField";
import { ReminderTimingsField } from "@/components/ReminderTimingsField";
import { SessionPlanningFields, SessionRecurrenceField } from "@/components/sessions/SessionPlanningFields";
import { AdvancedOptions } from "@/components/sessions/AdvancedOptions";
import { MAX_MESSAGE_TEXT_LENGTH } from "@/lib/message-template-rules";
import { VALIDATION_ERROR_KEY } from "@/lib/validations";

/** Erreurs de redirection (`/sessions?error=…`) qui portent sur une option avancée : la section s'ouvre. */
export function isAdvancedCreateError(error: string | undefined): boolean {
  return error === "deadline_apres_session" || error === VALIDATION_ERROR_KEY;
}

/**
 * Champs du formulaire « Nouvelle soirée » : « Soirée rapide » = jeu (s'il est présélectionné),
 * date et heure, invités ; tout le reste vit dans « Options avancées », repliée par défaut.
 * Les champs avancés restent dans le DOM : une soirée créée sans les ouvrir est postée avec les
 * valeurs par défaut d'avant.
 */
export function SessionCreateFields({ teamOptions, visibilityEnabled, preselectedGame, potes, tagOptions, minDate, prefillDate, prefillTime, initialGuestIds = [], error }: {
  teamOptions: { id: string; name: string; memberIds: string[] }[];
  visibilityEnabled: boolean;
  preselectedGame: (GameWarningsData & { id: string; name: string }) | null;
  potes: NotifyRecipientCandidate[];
  tagOptions: NotifyTagOption[];
  minDate: string;
  prefillDate?: string;
  prefillTime?: string;
  initialGuestIds?: string[];
  error?: string;
}) {
  const [teamTarget, setTeamTarget] = useState<HTMLDivElement | null>(null);
  const [team, setTeam] = useState<{ id: string; guests: string[] | null }>({ id: "", guests: null });
  const [visibility, setVisibility] = useState("PRIVATE");
  const teamSelect = useRef<HTMLSelectElement>(null);
  const visibilitySelect = useRef<HTMLSelectElement>(null);
  const membersOf = (id: string) => teamOptions.find((option) => option.id === id)?.memberIds ?? null;

  // Choix faits avant que React soit prêt : repris au montage ; les cases cochées à la main s'ajoutent à la famille.
  useLayoutEffect(() => {
    if (visibilitySelect.current) setVisibility(visibilitySelect.current.value);
    const id = teamSelect.current?.value;
    if (!id) return;
    const ticked = [...(teamSelect.current?.form?.querySelectorAll<HTMLInputElement>('input[name="notifyUserId"]:checked') ?? [])].map((input) => input.value);
    setTeam({ id, guests: [...new Set([...(membersOf(id) ?? []), ...ticked])] });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- au montage seulement
  }, []);
  return (
    <>
    <h2 id="nouvelle-soiree" className="scroll-mt-24 font-semibold text-foreground">Nouvelle soirée</h2>

    {preselectedGame && (
      <div className="flex flex-col gap-2 rounded-lg bg-accent/10 p-3 text-sm text-accent">
        <input type="hidden" name="gameId" value={preselectedGame.id} />
        <p>🎮 Cette soirée proposera automatiquement <strong>{preselectedGame.name}</strong></p>
        <GameWarnings game={preselectedGame} />
      </div>
    )}

    <SessionPlanningFields teamTarget={teamTarget} guestReset={team.id} potes={potes} tags={tagOptions} minDate={minDate} initialDate={prefillDate} initialTime={prefillTime} initialGuestIds={team.guests ?? initialGuestIds} showRecurrence={false} visibility={visibility} />

    <AdvancedOptions openOnError={isAdvancedCreateError(error)}>
    <div ref={setTeamTarget} className="flex items-center gap-2 text-sm">
      {potes.length > 0 && <span>Inviter les membres de ma famille</span>}
    </div>
    {teamOptions.length > 0 && <label className="flex flex-col gap-1 text-xs text-muted">
      Associer à une famille (facultatif)
      <select ref={teamSelect} name="communityTeamId" value={team.id} onChange={(event) => setTeam({ id: event.target.value, guests: membersOf(event.target.value) })} className="rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground">
        <option value="">Aucune famille</option>
        {teamOptions.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
      </select>
      <span>La création de la soirée confirme l’invitation des membres cochés de la famille. Tu peux modifier la sélection avant de créer.</span>
    </label>}
    {visibilityEnabled && <label className="flex flex-col gap-1 text-xs text-muted">
      Visibilité de la soirée
      <select ref={visibilitySelect} name="visibility" value={visibility} onChange={(event) => setVisibility(event.target.value)} className="rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground">
        <option value="PRIVATE">Privée</option>
        <option value="PUBLIC">Publique</option>
        <option value="APPLICATION">Sur candidature</option>
      </select>
      <span>
        La visibilité règle qui peut découvrir la soirée, pas qui reçoit une invitation.
        Une soirée publique est annoncée dans #🎮・soirées dès sa création, même avant le choix du
        jeu : la carte indique « vote en cours », puis le jeu retenu y apparaît une fois le vote terminé.
        Pour une soirée sur candidature, règle les places sur sa page, dans « Places et liste d&apos;attente »,
        une fois le jeu retenu.
      </span>
    </label>}
    <label className="flex flex-col gap-1 text-xs text-muted">
      Nom (facultatif)
      <input name="name" type="text" maxLength={80} placeholder="Ex. : Soirée coop du vendredi" autoComplete="off" className="rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background" />
    </label>


    <SessionRecurrenceField />

    <div className="flex flex-col gap-1">
      <label className="text-xs text-muted" htmlFor="deadline-offset">
        Fin des votes
      </label>
      <select
        id="deadline-offset"
        name="deadlineOffset"
        defaultValue="6"
        className="rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <option value="0.5">30 min avant la soirée</option>
        <option value="1">1h avant la soirée</option>
        <option value="2">2h avant la soirée</option>
        <option value="6">6h avant la soirée</option>
        <option value="12">12h avant la soirée</option>
        <option value="24">24h avant la soirée</option>
        <option value="48">48h avant la soirée</option>
      </select>
      <p className="text-xs text-muted">
        Si la soirée est trop proche pour ce délai, la fin des votes est automatiquement placée 30 min avant la soirée (jamais dans le passé).
      </p>
    </div>

    <details className="text-sm text-muted">
      <summary className="cursor-pointer py-1 select-none">
        Choisir une date/heure précise à la place
      </summary>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted" htmlFor="deadline-date">
            Date limite
          </label>
          <input
            id="deadline-date"
            type="date"
            name="deadlineDate"
            className="rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted" htmlFor="deadline-time">
            Heure limite
          </label>
          <input
            id="deadline-time"
            type="time"
            name="deadlineTime"
            className="rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          />
        </div>
      </div>
    </details>

    <ReminderTimingsField />

    <div className="flex flex-col gap-1">
      <label className="text-xs text-muted" htmlFor="custom-reminder">
        Message de rappel personnalisé (optionnel)
      </label>
      <textarea
        id="custom-reminder"
        name="customReminderMessage"
        rows={2}
        maxLength={MAX_MESSAGE_TEXT_LENGTH}
        placeholder="Ex. : Yo, ce soir on joue à Valheim à 21 h, tu viens ?"
        aria-describedby="custom-reminder-help"
        className="rounded-lg border border-border bg-background px-3 py-3 text-base text-foreground placeholder:text-faint focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      />
      <p id="custom-reminder-help" className="text-xs text-muted">
        Ce message remplace le texte habituel du rappel. Exemple : « Yo, ce soir on joue à Valheim à 21 h, tu viens ? »
      </p>
    </div>
    </AdvancedOptions>
    </>
  );
}
