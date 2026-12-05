"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { saveGameRolesAction, type SaveGameRolesState } from "@/app/profil/roles/actions";
import type { GameRoleRow } from "@/lib/discord-game-roles";

/** Une case par rôle de jeu, cochée si le membre a déjà le rôle sur Discord ; un message par rôle modifié après enregistrement. */
export function GameRolesForm({ rows }: { rows: GameRoleRow[] }) {
  const [state, action, pending] = useActionState<SaveGameRolesState, FormData>(saveGameRolesAction, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <ul className="grid gap-2 sm:grid-cols-2" aria-label="Rôles de jeu">
        {rows.map((row) => (
          <li key={row.id} className="min-w-0">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground">
              <input type="hidden" name="listed" value={row.id} />
              <input
                type="checkbox"
                name="role"
                value={row.id}
                defaultChecked={row.owned}
                disabled={pending}
                className="size-5 shrink-0 accent-[var(--accent)]"
              />
              <span className="min-w-0 break-words font-medium">{row.name}</span>
              {!row.assignable && <span className="ml-auto shrink-0 text-xs text-muted">Indisponible</span>}
            </label>
          </li>
        ))}
      </ul>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Enregistrement…" : "Enregistrer"}
      </Button>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-destructive">{state.error}</p>
      )}
      {state?.ok && (
        <ul role="status" aria-live="polite" className="flex flex-col gap-1 text-sm">
          {state.results.every((result) => result.outcome === "unchanged") && <li className="text-muted">Aucun changement : tes rôles sont déjà à jour sur Discord.</li>}
          {state.results.filter((result) => result.outcome !== "unchanged").map((result) => (
            <li key={result.roleId} className={result.outcome === "error" || result.outcome === "refused" ? "text-destructive" : "text-foreground"}>
              {result.message}
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
