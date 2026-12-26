"use client";

import "./v6-trophees.css";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { saveFeaturedAction, saveStatusAction, type HighlightResult } from "@/app/profil/highlights-actions";
import { Button } from "@/components/ui/Button";
import { plural } from "@/lib/plural";
import { SHOWCASE_MAX, SHOWCASE_MIN } from "@/lib/profile-cosmetics";
import type { TrophyRoom } from "@/lib/profile-highlights";
import { STATUS_DURATIONS, STATUS_MAX } from "@/lib/profile-highlights-rules";
import { formatInstantFr } from "@/lib/wallclock";
import { Panel } from "./V6Home";

type Status = { text: string; expiresAt: Date } | null;

const DAY = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric" });

function Feedback({ result }: { result: HighlightResult | null }) {
  return <p className="v6-trophy-feedback" role="status" data-ok={result?.ok}>{result?.message}</p>;
}

/** Statut affiché sous le nom. */
export function V6StatusLine({ status }: { status: Status }) {
  return status && <p className="v6-status-line"><span className="sr-only">Statut du moment : </span>{status.text}</p>;
}

export function V6StatusEditor({ status }: { status: Status }) {
  const [result, action, pending] = useActionState(saveStatusAction, null);
  const saved = status?.text ?? "";
  // Champ contrôlé : il ne suit la valeur enregistrée que lorsqu'elle change ; un refus laisse la saisie en place.
  const [field, setField] = useState({ saved, text: saved });
  if (field.saved !== saved) setField({ saved, text: saved });
  const input = useRef<HTMLInputElement>(null);
  // Le bouton cliqué est désactivé pendant l'envoi (« Effacer » disparaît même) : le focus revient au champ.
  useEffect(() => { if (result && document.activeElement === document.body) input.current?.focus(); }, [result]);
  return (
    <Panel title="Statut du moment">
      <form action={action} onReset={(e) => e.preventDefault()} className="v6-status-form">
        <label><span>Ton statut ({STATUS_MAX} caractères, sans lien ni mention)</span>
          <input ref={input} name="text" maxLength={STATUS_MAX} value={field.text} onChange={(e) => setField({ saved, text: e.target.value })} placeholder="Chaud pour une partie ce soir" autoComplete="off" />
        </label>
        <label><span>Visible pendant</span>
          <select name="duration" defaultValue="1j">{STATUS_DURATIONS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select>
        </label>
        <div className="v6-row">
          <Button type="submit" name="intent" value="save" variant="primary" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</Button>
          {status && <Button type="submit" name="intent" value="clear" disabled={pending}>Effacer</Button>}
        </div>
      </form>
      <p className="v6-muted">{status ? `Visible jusqu’au ${formatInstantFr(status.expiresAt)}, par ceux qui peuvent voir ta fiche.` : "Aucun statut affiché. Seuls ceux qui peuvent voir ta fiche le verront."}</p>
      <Feedback result={result} />
    </Panel>
  );
}

function FeaturedForm({ badges }: { badges: TrophyRoom["badges"] }) {
  const [result, action, pending] = useActionState(saveFeaturedAction, null);
  const [chosen, setChosen] = useState(() => new Set(badges.filter((b) => b.featured).map((b) => b.id)));
  if (badges.length < SHOWCASE_MIN) return <p className="v6-muted">Dès {SHOWCASE_MIN} badges, tu pourras en mettre en avant.</p>;
  const toggle = (id: string, on: boolean) => setChosen((previous) => { const next = new Set(previous); if (on) next.add(id); else next.delete(id); return next; });
  return (
    <details className="v6-trophy-pick">
      <summary className="gn-button gn-button-secondary">Choisir les badges en vedette</summary>
      {/* React vide le formulaire après une action : on le refuse, le choix reste tel que saisi. */}
      <form action={action} onReset={(e) => e.preventDefault()}>
        <p className="v6-muted">Choisis {SHOWCASE_MIN} à {SHOWCASE_MAX} badges, ou aucun. {chosen.size} {plural(chosen.size, "choisi")}.</p>
        <ul>{badges.map((b) => <li key={b.id}><label>
          <input type="checkbox" name="badge" value={b.id} checked={chosen.has(b.id)} disabled={!chosen.has(b.id) && chosen.size >= SHOWCASE_MAX} onChange={(e) => toggle(b.id, e.target.checked)} />
          <span aria-hidden="true">{b.icon}</span> {b.name}
        </label></li>)}</ul>
        <Button type="submit" variant="primary" disabled={pending}>{pending ? "Enregistrement…" : "Mettre en avant"}</Button>
      </form>
      <Feedback result={result} />
    </details>
  );
}

export function V6TrophyRoom({ room, own = false }: { room: TrophyRoom; own?: boolean }) {
  const total = room.badges.length + room.awards.reduce((sum, a) => sum + a.count, 0);
  return (
    <Panel title="Salle des trophées" aside={total > 0 && <span className="gn-pill">{total} {plural(total, "trophée")}</span>}>
      {total === 0 && <p className="v6-empty">{own ? "Ta salle est vide pour l’instant : tes badges et récompenses de soirée s’y rangeront." : "Aucun trophée pour l’instant."}</p>}
      {room.badges.length > 0 && <ul className="v6-trophies">{room.badges.map((b) => (
        <li key={b.id} data-featured={b.featured}>
          <span className="v6-trophy-icon" aria-hidden="true">{b.icon}</span>
          {b.featured && <em>En vedette</em>}
          <b>{b.name}</b><small>{b.description}</small><small>{DAY.format(b.unlockedAt)}</small>
        </li>
      ))}</ul>}
      {room.awards.length > 0 && <>
        <h3 className="v6-trophy-sub">Récompenses de soirée</h3>
        <ul className="v6-trophies">{room.awards.map((a) => <li key={a.id}><span className="v6-trophy-icon" aria-hidden="true">{a.icon}</span><b>{a.name}</b><small>{a.count} fois</small></li>)}</ul>
      </>}
      {own && room.badges.length > 0 && <FeaturedForm badges={room.badges} />}
      {own && <p className="v6-row">
        <Link className="v6-link" href="/profil/superlatifs">Récompenses de soirée en détail</Link>
        <Link className="v6-link" href="/profil/badges">Badges : raretés, catégories et dates</Link>
      </p>}
    </Panel>
  );
}
