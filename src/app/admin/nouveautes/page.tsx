import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { AppUpdateAnnounceDialog } from "@/components/admin/AppUpdateAnnounceDialog";
import { Card } from "@/components/ui/Card";
import { requireAdmin } from "@/lib/admin";
import { currentAppUpdateAnnouncement, isAppUpdateAnnounceEnabled, listAppUpdateServers, missingBotSettings, type AppUpdateServer } from "@/lib/app-update-announce";
import { isCommunityAdminEnabled } from "@/lib/community-admin";
import { pageMetadata } from "@/lib/page-title";

export const dynamic = "force-dynamic";
export const metadata = pageMetadata("Annoncer les nouveautés · Admin");

const moment = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" });

/** Gras et lien, comme Discord les affiche. */
function DiscordText({ text }: { text: string }) {
  return text.split(/(\*\*[^*]+\*\*|https:\/\/\S+)/).map((part, index) =>
    part.startsWith("**") ? <strong key={index}>{part.slice(2, -2)}</strong>
      : part.startsWith("https://") ? <a key={index} href={part} className="break-all text-accent underline underline-offset-4">{part}</a>
        : <Fragment key={index}>{part}</Fragment>);
}

function announcedText({ requestedAt, status, sentAt }: NonNullable<AppUpdateServer["announced"]>): string {
  if (status === "SENT") return `Déjà annoncée : envoyée le ${moment.format(sentAt ?? requestedAt)}.`;
  const asked = `Déjà annoncée : demandée le ${moment.format(requestedAt)}`;
  if (status === "PENDING" || status === "RESERVED") return `${asked}, en attente d’envoi.`;
  if (status === "FAILED") return `${asked}, envoi en échec.`;
  return `${asked}${status === "SKIPPED" ? ", envoi abandonné" : ""}.`;
}

export default async function AppUpdateAnnouncePage() {
  const admin = await requireAdmin();
  if (!admin) notFound();
  const enabled = isAppUpdateAnnounceEnabled();
  const announcement = enabled ? currentAppUpdateAnnouncement() : null;
  const ready = announcement !== null && typeof announcement !== "string" ? announcement : null;
  const servers = ready ? await listAppUpdateServers(ready.updateId) : [];
  const missing = missingBotSettings();
  const blocker = !enabled ? "L’annonce est éteinte. Allume APP_UPDATE_ANNOUNCE_ENABLED (avec la V6) pour l’utiliser."
    : announcement === "nothing" ? "Aucune nouveauté à annoncer pour le moment."
      : announcement === "no_origin" ? "L’adresse publique de l’app est inconnue ici : aucune annonce ne peut partir."
        : missing.length > 0 ? `Le bot Discord est éteint. À régler : ${missing.join(", ")}.` : null;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <Link href="/admin" className="inline-flex min-h-11 items-center self-start text-sm text-accent underline-offset-4 hover:underline">← Administration</Link>
      <header>
        <h1 className="text-2xl font-semibold text-foreground">Annoncer les nouveautés</h1>
        <p className="mt-2 text-sm text-muted">Un message dans le salon des soirées, une seule fois par mise à jour et par serveur. Rien ne part sans ta confirmation.</p>
      </header>
      {blocker ? <p role="status" className="rounded-lg bg-warning/15 p-3 text-sm break-words text-foreground">{blocker}</p> : null}
      {ready ? <>
        <Card>
          <h2 className="text-lg font-semibold text-foreground">Aperçu du message</h2>
          <div data-testid="apercu" className="mt-4 rounded-lg border-l-4 border-accent bg-background p-4 text-sm text-foreground">
            <p className="font-semibold">{ready.embed.title}</p>
            <p className="mt-2 leading-relaxed whitespace-pre-line"><DiscordText text={ready.embed.description ?? ""} /></p>
          </div>
        </Card>
        <Card>
          <h2 className="text-lg font-semibold text-foreground">Serveurs</h2>
          {servers.length === 0 ? <p className="mt-3 text-sm text-muted">Aucun serveur actif.</p> : (
            <ul className="mt-3 flex flex-col">
              {servers.map(({ id, name, channelReady, announced }) => (
                <li key={id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="font-medium break-words text-foreground">{name}</p>
                    <p role="status" className="text-sm text-muted">
                      {announced ? announcedText(announced) : channelReady ? "Pas encore annoncée." : "Salon des soirées non réglé."}
                    </p>
                    {announced?.status === "FAILED" ? <Link href="/admin?tab=nettoyage" className="inline-flex min-h-11 items-center text-sm text-accent underline underline-offset-4">Réessayer depuis Nettoyage, avec ce serveur affiché</Link> : null}
                    {!announced && !channelReady && isCommunityAdminEnabled() ? <Link href="/admin?tab=communautes" className="inline-flex min-h-11 items-center text-sm text-accent underline underline-offset-4">Régler le salon</Link> : null}
                  </div>
                  {!blocker && !announced && channelReady ? <AppUpdateAnnounceDialog communityId={id} serverName={name} fingerprint={ready.fingerprint} /> : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </> : null}
    </div>
  );
}
