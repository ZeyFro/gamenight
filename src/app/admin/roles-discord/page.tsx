import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { previewRankRoles, rankRoleCandidates, rankRoleQueueReady, readRankRoleGuild, WITHDRAW_STATUSES, type MemberPreview, type RankRoleIntent } from "@/lib/discord-rank-roles";
import { GRADE_ROLE_BLUEPRINT, RANK_ROLE_BLUEPRINT, rankRolesEnabled, rankRolesMode, readRankRolesConfig, type RankRolesConfig } from "@/lib/discord-rank-roles-rules";
import { pageMetadata } from "@/lib/page-title";
import { plural } from "@/lib/plural";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { ConfirmSubmitButton } from "@/components/projets/ConfirmSubmitButton";
import { Card } from "@/components/ui/Card";
import { rollbackRankRolesAction, syncRankRolesAction } from "./actions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = pageMetadata("Rangs et grades sur Discord · Admin");

const MODES = {
  essai: "Mode essai : rien n’est écrit sur Discord.",
  execute: "Mode réel : les rôles sont posés et retirés sur Discord.",
  rollback: "Mode retour arrière : seuls les retraits sont permis.",
} as const;

const REFUSALS: Record<string, string> = {
  essai: "Rien n’a été écrit : ce bouton n’est pas permis dans le mode actuel.",
  not_ready: "Rien n’a été mis en file : le bot ou la file d’envoi est éteint.",
  unavailable: "Cette communauté n’est pas active ou n’a pas de serveur Discord.",
  config: "La correspondance des rôles est absente ou invalide.",
  blocked: "Rien n’a été mis en file : un rôle déclaré pose problème. Lance l’aperçu pour voir lequel.",
  discord: "Discord n’a pas répondu : rien n’a été mis en file.",
  wait: "Discord demande d’attendre : rien n’a été mis en file. Réessaie dans une minute.",
  nothing: "Rien n’a été mis en file : personne à mettre à jour.",
  invalid: "Demande invalide.",
  rate: "Trop de demandes, réessaie dans quelques minutes.",
};

const STATES: Record<MemberPreview["state"], string | null> = {
  read: null,
  left: "N’est plus sur le serveur Discord.",
  unreadable: "Discord n’a pas répondu pour ce membre.",
  refused: "Discord a refusé le dernier essai pour ce membre.",
  waiting: "Discord demande d’attendre : la pose reprendra toute seule.",
};

const link = "inline-flex min-h-11 items-center rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-surface-hover";
const params = (values: Record<string, string>) => `/admin/roles-discord?${new URLSearchParams(values)}`;

/** E04 : aperçu de ce qui changerait, mise en file par lots de 25 et retour arrière. */
export default async function AdminRankRolesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  if (!admin) redirect("/");
  if (!rankRolesEnabled()) notFound();
  const query = await searchParams;
  const communities = await prisma.community.findMany({ where: { status: { in: [...WITHDRAW_STATUSES] }, discordGuildId: { not: null } }, orderBy: { name: "asc" }, select: { id: true, name: true, status: true, discordGuildId: true } });
  const community = communities.find((entry) => entry.id === query.c) ?? communities.find((entry) => entry.status === "ACTIVE") ?? communities[0];
  // Communauté suspendue ou archivée : on peut encore retirer, plus poser.
  const active = community?.status === "ACTIVE";
  const mode = rankRolesMode();
  const intent: RankRoleIntent = query.sens === "retour" || !active ? "rollback" : "sync";
  const config = community ? readRankRolesConfig(community.discordGuildId!) : null;
  const declared = config?.status === "ok" ? config.config : null;
  const after = query.lot && query.lot !== "debut" && /^[\w-]{1,191}$/.test(query.lot) ? query.lot : null;
  const asked = Boolean(community && query.lot);
  const allowed = asked && checkRateLimit(admin.id, "rankRolesPreview", { limit: 12 });
  const guild = allowed ? await readRankRoleGuild(community.id, community.discordGuildId!, declared) : null;
  const preview = guild?.status === "ok" && (declared || intent === "rollback")
    ? await previewRankRoles({ communityId: community.id, guildId: community.discordGuildId!, config: declared, intent, after })
    : null;
  const label = roleLabels(declared, guild?.status === "ok" ? guild.roles : []);
  const changes = preview?.members.filter((member) => member.add.length || member.remove.length || member.foreign.length || member.unconfirmed.length || STATES[member.state]) ?? [];
  const problems = guild?.status === "ok" ? guild.inspection?.problems ?? [] : [];
  const canWrite = rankRoleQueueReady() && mode === (intent === "sync" ? "execute" : "rollback") && (intent === "rollback" || problems.length === 0);
  const queued = query.r === "queued";
  const count = Number(query.n) || 0;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground sm:text-2xl">Rangs et grades sur Discord</h1>
        <p className="mt-1 text-sm text-muted">Le rang de la Tour place chaque membre dans la liste Discord, son grade GameNight colore son pseudo. GameNight ne crée aucun rôle.</p>
        <Link href="/admin" className="inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline">← Administration</Link>
      </div>
      <p role="status" className="rounded-xl border border-border bg-surface px-4 py-3 text-sm font-medium text-foreground">{MODES[mode]}</p>
      {query.r && (
        <p role={queued ? "status" : "alert"} className={`text-sm ${queued ? "text-foreground" : "text-destructive"}`}>
          {queued ? `${count} ${plural(count, "membre")} en file. La file en traite 25 par passage : relance l’aperçu dans quelques minutes pour vérifier.${Number(query.reste) > 0 ? ` Il en reste ${Number(query.reste)} : relance ensuite.` : ""}` : REFUSALS[query.r] ?? REFUSALS.invalid}
        </p>
      )}
      {queued && community && query.suite && <Link prefetch={false} href={params({ c: community.id, lot: query.suite, ...(mode === "rollback" ? { sens: "retour" } : {}) })} className={`${link} self-start`}>Aperçu du lot suivant</Link>}
      {!community && <p className="text-sm text-muted">Aucune communauté active reliée à un serveur Discord.</p>}
      {community && communities.length > 1 && (
        <nav aria-label="Communautés" className="flex flex-wrap gap-2">
          {communities.map((entry) => <Link key={entry.id} href={params({ c: entry.id })} aria-current={entry.id === community.id ? "page" : undefined} className={`${link} ${entry.id === community.id ? "border-accent" : ""}`}>{entry.name}</Link>)}
        </nav>
      )}
      {community && (
        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold text-foreground">{community.name}</h2>
          {!active && <p className="text-sm text-muted">Cette communauté est suspendue ou archivée : seul le retour arrière est possible.</p>}
          {active && config?.status === "missing" && <p className="text-sm text-muted">Aucun rôle déclaré pour ce serveur. Crée les rôles de la liste ci-dessous, puis déclare leurs identifiants (docs/ROLES_DISCORD_E04.md).</p>}
          {config?.status === "invalid" && <p role="alert" className="text-sm text-destructive">{config.reason}</p>}
          <div className="flex flex-wrap gap-2">
            {active && <Link prefetch={false} href={params({ c: community.id, lot: "debut" })} className={link}>{declared ? "Aperçu des changements" : "Lire les rôles du serveur"}</Link>}
            <Link prefetch={false} href={params({ c: community.id, lot: "debut", sens: "retour" })} className={link}>Aperçu du retour arrière</Link>
          </div>
          {asked && !allowed && <p role="alert" className="text-sm text-destructive">{REFUSALS.rate}</p>}
          {guild?.status === "unreadable" && <p role="alert" className="text-sm text-destructive">{guild.reason} Rien n’a été modifié.</p>}
          {intent === "sync" && problems.length > 0 && <Notes title="À corriger sur Discord avant toute écriture" items={problems} alert />}
          {intent === "sync" && guild?.status === "ok" && (guild.inspection?.warnings.length ?? 0) > 0 && <Notes title="Affichage à vérifier" items={guild.inspection!.warnings} />}
          {guild?.status === "ok" && !declared && <Candidates items={rankRoleCandidates(guild.roles)} />}
        </Card>
      )}
      {community && preview && (
        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold text-foreground">{intent === "sync" ? "Ce qui changerait" : "Ce que le retour arrière retirerait"}</h2>
          <p className="text-sm text-muted">
            {`${preview.members.length} ${plural(preview.members.length, "membre")} ${plural(preview.members.length, "lu")} sur ${preview.total}, ${changes.length} à regarder.`}
          </p>
          {preview.limited && <p role="alert" className="text-sm text-destructive">Discord demande de patienter : la fin de ce lot n’a pas été lue. Réessaie dans une minute.</p>}
          {preview.unreachable > 0 && <p className="text-sm text-muted">{`${preview.unreachable} ${plural(preview.unreachable, "compte supprimé", "comptes supprimés")} : le rôle éventuel est à retirer à la main sur Discord.`}</p>}
          {changes.length === 0 ? <p className="text-sm text-muted">Rien à changer dans ce lot.</p> : (
            <ul className="flex flex-col gap-2" aria-label="Membres à regarder">
              {changes.map((member) => (
                <li key={member.userId} className="rounded-xl border border-border px-3 py-2 text-sm">
                  <p className="break-words font-medium text-foreground">{member.name}</p>
                  {member.add.length > 0 && <p className="text-foreground">Ajouter : {member.add.map(label).join(", ")}</p>}
                  {member.remove.length > 0 && <p className="text-foreground">Retirer : {member.remove.map(label).join(", ")}</p>}
                  {member.foreign.length > 0 && <p className="text-muted">Donné à la main, laissé en place : {member.foreign.map(label).join(", ")}. Pour laisser GameNight le gérer, ajoute son identifiant ({member.foreign.join(", ")}) dans «&nbsp;adoptes&nbsp;».</p>}
                  {member.unconfirmed.length > 0 && <p className="text-muted">Pose jamais confirmée par Discord : {member.unconfirmed.map(label).join(", ")}. GameNight le considère comme posé par lui et le retirera au retour arrière. Si tu l’as donné à la main, remets-le ensuite.</p>}
                  {member.hidden && <p className="text-muted">Profil masqué : aucun rôle posé.</p>}
                  {STATES[member.state] && <p className="text-muted">{STATES[member.state]}</p>}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && preview.members.length > 0 && (
              <form action={intent === "sync" ? syncRankRolesAction : rollbackRankRolesAction}>
                <input type="hidden" name="communityId" value={community.id} />
                {after && <input type="hidden" name="after" value={after} />}
                {preview.next && <input type="hidden" name="next" value={preview.next} />}
                {intent === "sync"
                  ? <ConfirmSubmitButton variant="primary" size="md" message="Poser et retirer ces rôles sur Discord ?">Appliquer ce lot</ConfirmSubmitButton>
                  : <ConfirmSubmitButton size="md" message="Retirer à ces membres les rôles posés par GameNight ?">Retirer les rôles de ce lot</ConfirmSubmitButton>}
              </form>
            )}
            {preview.next && <Link prefetch={false} href={params({ c: community.id, lot: preview.next, ...(intent === "rollback" ? { sens: "retour" } : {}) })} className={link}>Lot suivant</Link>}
          </div>
        </Card>
      )}
      <Card className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold text-foreground">Rôles à créer</h2>
        <p className="text-sm text-muted">Du plus haut au plus bas, tous sous le rôle du bot, sans aucune permission et non mentionnables.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Rangs : affichés séparément, sans couleur</h3>
            <ul className="mt-2 flex flex-col gap-1 text-sm text-foreground">{RANK_ROLE_BLUEPRINT.map((role) => <li key={role.key}>{role.name}</li>)}</ul>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Grades : colorés, pas affichés séparément</h3>
            <ul className="mt-2 flex flex-col gap-1 text-sm text-foreground">
              {GRADE_ROLE_BLUEPRINT.map((role) => (
                <li key={role.key} className="flex items-center gap-2">
                  <span aria-hidden="true" className="size-4 shrink-0 rounded-full border border-border" style={{ backgroundColor: role.color }} />
                  <span>{role.name} <code className="text-muted">{role.color}</code></span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>
    </main>
  );
}

/** Nom lisible d'un rôle : sa clé déclarée, sinon son nom Discord, sinon son identifiant. */
function roleLabels(config: RankRolesConfig | null, roles: ReadonlyArray<{ id: string; name: string }>) {
  const names = new Map(roles.map((role) => [role.id, role.name]));
  for (const [key, id] of config?.rangs ?? []) names.set(id, `rang ${key}`);
  for (const [key, id] of config?.grades ?? []) names.set(id, `grade ${key}`);
  return (id: string) => names.get(id) ?? id;
}

function Notes({ title, items, alert = false }: { title: string; items: string[]; alert?: boolean }) {
  return (
    <div role={alert ? "alert" : undefined}>
      <h3 className={`text-sm font-semibold ${alert ? "text-destructive" : "text-foreground"}`}>{title}</h3>
      <ul className="mt-1 list-disc space-y-1 break-words pl-5 text-sm text-foreground">{items.map((item) => <li key={item}>{item}</li>)}</ul>
    </div>
  );
}

function Candidates({ items }: { items: Array<{ key: string; id: string; name: string }> }) {
  if (!items.length) return <p className="text-sm text-muted">Aucun rôle du serveur ne porte le nom d’un rang ou d’un grade.</p>;
  return (
    <div>
      <h3 className="text-sm font-semibold text-foreground">Rôles déjà présents au même nom</h3>
      <p className="text-sm text-muted">Simple proposition : aucun n’est utilisé tant que tu ne l’as pas déclaré. S’il ouvre un salon, crée plutôt un rôle neuf.</p>
      <ul className="mt-1 list-disc space-y-1 break-words pl-5 text-sm text-foreground">{items.map((item) => <li key={item.id}>{item.key} : « {item.name} » <code className="text-muted">{item.id}</code></li>)}</ul>
    </div>
  );
}
