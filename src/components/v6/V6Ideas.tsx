"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import type { IdeaStatus } from "@prisma/client";
import "./v6-idees.css";
import { createIdeaAction, deleteIdeaAction, setIdeaHiddenAction, setIdeaStatusAction, supportIdeaAction, updateIdeaAction } from "@/app/idees/actions";
import type { IdeasScreen } from "@/app/idees/reads";
import { Modal } from "@/components/cartes/Modal";
import { Avatar } from "@/components/ui/Avatar";
import { Button, ButtonLink } from "@/components/ui/Button";
import { DAILY_IDEA_LIMIT, IDEA_BODY_MAX, IDEA_REFUSAL_REASON_MAX, IDEA_STATUS_LABELS, IDEA_TITLE_MAX, type IdeaSort } from "@/lib/idea-box/rules";
import type { IdeaView } from "@/lib/idea-box/service";
import { plural } from "@/lib/plural";

const UNREACHABLE = "Pas de réponse. Vérifie ta connexion et réessaie.";
const DAY = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });
const capital = (value: string) => value[0].toUpperCase() + value.slice(1);
const href = (sort: IdeaSort, page = 1) => {
  const query = [...(sort === "recent" ? ["tri=recentes"] : []), ...(page > 1 ? [`page=${page}`] : [])].join("&");
  return query ? `/idees?${query}` : "/idees";
};

type Opened = { kind: "create" } | { kind: "edit" | "delete" | "manage"; idea: IdeaView };
type Send = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string, then?: () => void) => void;

/** Boîte à idées V6 : la liste d'abord, une seule fenêtre à la fois pour écrire. */
export function V6Ideas({ screen, sort, page }: { screen: IdeasScreen; sort: IdeaSort; page: number }) {
  const router = useRouter();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const list = useRef<HTMLElement>(null);

  // L'idée ouverte est déjà affichée au-dessus : elle n'apparaît pas deux fois.
  const ideas = screen.ideas.filter((idea) => idea.id !== screen.focus?.id);
  const open = (next: Opened | null) => { setError(null); setOpened(next); };
  const send: Send = async (action, done, then) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (!result.ok) setError(result.error);
      else {
        setNotice(done);
        setOpened(null);
        then?.();
      }
    } catch (cause) {
      console.error("[idees] envoi", cause);
      setError(UNREACHABLE);
    }
    setBusy(false);
  };

  return (
    <div className="v6-page">
      <header className="v6-title"><div><h1>Boîte à idées</h1><p>Propose, soutiens : les idées les plus soutenues passent en tête.</p></div></header>
      {screen.focus !== undefined && (
        <section className="v6-idea-focus" aria-labelledby="idee-ouverte">
          <h2 id="idee-ouverte">{screen.focus?.isMine ? "Ton idée" : "L’idée ouverte"}</h2>
          {screen.focus
            ? <ul><Idea key={screen.focus.id} idea={screen.focus} isAdmin={screen.isAdmin} onOpen={open} /></ul>
            : <p className="gn-card v6-card v6-empty">Cette idée n’est plus visible.</p>}
        </section>
      )}
      <div className="v6-ideas">
        <aside className="gn-card v6-card v6-idea-pitch" aria-labelledby="idea-pitch">
          <h2 id="idea-pitch">Une idée pour GameNight ?</h2>
          <p className="v6-muted">Tout le serveur peut la lire et la soutenir. Tu es prévenu dans l’application quand elle avance.</p>
          <Button variant="primary" onClick={() => open({ kind: "create" })}>Proposer une idée</Button>
          <small>{DAILY_IDEA_LIMIT} idées par jour au maximum</small>
        </aside>
        <section ref={list} tabIndex={-1} className="v6-stack v6-idea-main" aria-label="Idées du serveur">
          <nav className="v6-idea-sort" aria-label="Trier les idées">
            <Link href={href("top")} aria-current={sort === "top" ? "page" : undefined}>Les plus soutenues</Link>
            <Link href={href("recent")} aria-current={sort === "recent" ? "page" : undefined}>Les plus récentes</Link>
          </nav>
          <p role="status" className="v6-idea-notice">{notice}</p>
          {ideas.length === 0 && !(screen.focus && page === 1 && !screen.hasMore)
            ? <p className="gn-card v6-card v6-empty">{page > 1 ? <>Il n’y a plus d’idée ici. <Link href={href(sort)}>Revenir au début</Link></> : "Aucune idée pour l’instant. Lance la première !"}</p>
            : <ol className="v6-idea-list">{ideas.map((idea) => <Idea key={idea.id} idea={idea} isAdmin={screen.isAdmin} onOpen={open} />)}</ol>}
          {(page > 1 || screen.hasMore) && screen.ideas.length > 0 && (
            <nav className="v6-row" aria-label="Pages">
              {page > 1 && <ButtonLink href={href(sort, page - 1)}>← Page précédente</ButtonLink>}
              {screen.hasMore && <ButtonLink href={href(sort, page + 1)}>Page suivante →</ButtonLink>}
            </nav>
          )}
        </section>
      </div>

      {opened && (
        <Modal title={TITLES[opened.kind]} onClose={() => open(null)} locked={busy} fallback={list}>
          {opened.kind === "create" && <IdeaForm busy={busy} error={error} submit="Envoyer mon idée" onSubmit={(title, body) => send(() => createIdeaAction(title, body), "Merci, ton idée est en ligne !", () => router.push(href("recent")))} />}
          {opened.kind === "edit" && <IdeaForm idea={opened.idea} busy={busy} error={error} submit="Enregistrer" onSubmit={(title, body) => send(() => updateIdeaAction(opened.idea.id, title, body), "Idée modifiée.")} />}
          {opened.kind === "delete" && <>
            <p>« {opened.idea.title} » et ses soutiens seront supprimés pour de bon.</p>
            <Failure>{error}</Failure>
            <Button variant="destructive" disabled={busy} onClick={() => send(() => deleteIdeaAction(opened.idea.id), "Idée supprimée.")}>Supprimer</Button>
          </>}
          {opened.kind === "manage" && <Manage idea={opened.idea} busy={busy} error={error} send={send} />}
        </Modal>
      )}
    </div>
  );
}

const TITLES: Record<Opened["kind"], string> = { create: "Proposer une idée", edit: "Modifier mon idée", delete: "Supprimer cette idée ?", manage: "Gérer cette idée" };

const Failure = ({ children }: { children: ReactNode }) => <p role="alert" className="v6-idea-error">{children}</p>;

function Idea({ idea, isAdmin, onOpen }: { idea: IdeaView; isAdmin: boolean; onOpen: (opened: Opened) => void }) {
  return (
    <li className="gn-card v6-card v6-idea" data-hidden={idea.hidden || undefined}>
      <Support idea={idea} />
      <div>
        <h3>{idea.title}</h3>
        <p className="v6-idea-body">{idea.body}</p>
        {idea.refusalReason && <p className="v6-idea-reason"><b>Réponse :</b> {idea.refusalReason}</p>}
        <footer>
          <span className="v6-idea-author">
            <span aria-hidden="true"><Avatar src={idea.author.discordAvatar} alt={idea.author.name} size={24} /></span>
            <span>{idea.isMine ? "Toi" : idea.author.name} · {DAY.format(idea.createdAt)}</span>
          </span>
          <span className="v6-idea-status" data-status={idea.status}>{capital(IDEA_STATUS_LABELS[idea.status])}</span>
          {idea.hidden && <span className="v6-idea-status">Masquée</span>}
          {(idea.canEdit || isAdmin) && (
            <span className="v6-idea-tools">
              {idea.canEdit && <button type="button" aria-label={`Modifier « ${idea.title} »`} onClick={() => onOpen({ kind: "edit", idea })}>Modifier</button>}
              {idea.canEdit && <button type="button" aria-label={`Supprimer « ${idea.title} »`} onClick={() => onOpen({ kind: "delete", idea })}>Supprimer</button>}
              {isAdmin && <button type="button" aria-label={`Gérer « ${idea.title} »`} onClick={() => onOpen({ kind: "manage", idea })}>Gérer</button>}
            </span>
          )}
        </footer>
      </div>
    </li>
  );
}

const Arrow = () => <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 10.5 8 5.5l5 5" /></svg>;

/** Le compteur change tout de suite, et revient en arrière si le serveur refuse. */
function Support({ idea }: { idea: IdeaView }) {
  const [supported, setSupported] = useState(idea.supportedByMe);
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false);
  const count = idea.supports + Number(supported) - Number(idea.supportedByMe);
  const label = `${count} ${plural(count, "soutien")}`;
  if (idea.isMine || idea.hidden) return <div className="v6-idea-support"><Arrow /><b>{count}</b><small>{plural(count, "soutien")}</small></div>;

  async function toggle() {
    if (locked.current) return;
    locked.current = true;
    const next = !supported;
    setSupported(next);
    setError(null);
    try {
      const result = await supportIdeaAction(idea.id, next);
      if (!result.ok) {
        setSupported(!next);
        setError(result.error);
      }
    } catch (cause) {
      console.error("[idees] soutien", cause);
      setSupported(!next);
      setError(UNREACHABLE);
    }
    locked.current = false;
  }

  return (
    <div>
      <button type="button" className="v6-idea-support" aria-pressed={supported} aria-label={`Soutenir « ${idea.title} », ${label}`} onClick={toggle}><Arrow /><b>{count}</b><small>{supported ? "Soutenue" : "Soutenir"}</small></button>
      {error && <Failure>{error}</Failure>}
    </div>
  );
}

function IdeaForm({ idea, busy, error, submit, onSubmit }: { idea?: IdeaView; busy: boolean; error: string | null; submit: string; onSubmit: (title: string, body: string) => void }) {
  const [title, setTitle] = useState(idea?.title ?? "");
  const [body, setBody] = useState(idea?.body ?? "");
  return (
    <form className="v6-idea-form" onSubmit={(event: FormEvent) => { event.preventDefault(); onSubmit(title, body); }}>
      <label><span>Ton idée en une phrase (obligatoire) <small>{title.length} / {IDEA_TITLE_MAX}</small></span><input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={IDEA_TITLE_MAX} required placeholder="Un tournoi surprise chaque mois" /></label>
      <label><span>Explique un peu (obligatoire) <small>{body.length} / {IDEA_BODY_MAX}</small></span><textarea value={body} onChange={(event) => setBody(event.target.value)} maxLength={IDEA_BODY_MAX} required rows={5} placeholder="À quoi ça sert, comment tu l’imagines…" /></label>
      <Failure>{error}</Failure>
      <Button type="submit" variant="primary" disabled={busy || !title.trim() || !body.trim()}>{busy ? "Envoi…" : submit}</Button>
    </form>
  );
}

function Manage({ idea, busy, error, send }: { idea: IdeaView; busy: boolean; error: string | null; send: Send }) {
  const [status, setStatus] = useState<IdeaStatus>(idea.status);
  const [reason, setReason] = useState(idea.refusalReason ?? "");
  const refused = status === "REFUSED";
  return (
    <form className="v6-idea-form" onSubmit={(event) => { event.preventDefault(); send(() => setIdeaStatusAction(idea.id, status, reason), "État enregistré."); }}>
      <p className="v6-muted">« {idea.title} »</p>
      {!idea.hidden && <>
        <label><span>État</span><select value={status} onChange={(event) => setStatus(event.target.value as IdeaStatus)}>{(Object.keys(IDEA_STATUS_LABELS) as IdeaStatus[]).map((value) => <option key={value} value={value}>{capital(IDEA_STATUS_LABELS[value])}</option>)}</select></label>
        {refused && <label><span>Pourquoi ? Tout le serveur lira ce mot <small>{reason.length} / {IDEA_REFUSAL_REASON_MAX}</small></span><textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={IDEA_REFUSAL_REASON_MAX} required rows={3} /></label>}
      </>}
      <Failure>{error}</Failure>
      {!idea.hidden && <Button type="submit" variant="primary" disabled={busy || (refused && !reason.trim())}>Enregistrer l’état</Button>}
      <Button type="button" disabled={busy} onClick={() => send(() => setIdeaHiddenAction(idea.id, !idea.hidden), idea.hidden ? "Idée visible à nouveau." : "Idée masquée.")}>{idea.hidden ? "Rendre visible" : "Masquer l’idée"}</Button>
    </form>
  );
}
