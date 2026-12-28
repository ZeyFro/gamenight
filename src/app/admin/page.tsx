import { notFound } from "next/navigation";
import { isDiscordPlayEnabled } from "@/lib/discord-play-rules";
import { requireAdmin } from "@/lib/admin";
import { isCardTradesActive } from "@/lib/tcg/config";
import { AdminTabs, ADMIN_TAB_KEYS, type AdminTabKey } from "@/components/admin/AdminTabs";
import { MessagesTab } from "@/components/admin/MessagesTab";
import { SuperlativesTab } from "@/components/admin/SuperlativesTab";
import { BadgesTab } from "@/components/admin/BadgesTab";
import { PlayersTab } from "@/components/admin/PlayersTab";
import { JeuxStatsTab } from "@/components/admin/JeuxStatsTab";
import { ReglagesTab } from "@/components/admin/ReglagesTab";
import { ConfidentialiteTab } from "@/components/admin/ConfidentialiteTab";
import { NettoyageTab } from "@/components/admin/NettoyageTab";
import { CommunitiesTab } from "@/components/admin/CommunitiesTab";
import { isCommunityAdminEnabled } from "@/lib/community-admin";
import { pageMetadata } from "@/lib/page-title";
import { isVoicePresenceEnabled } from "@/lib/session-voice-config";
import Link from "next/link";
import { rankRolesEnabled } from "@/lib/discord-rank-roles-rules";
import { adminDashboardV2Enabled } from "@/lib/admin-dashboard-v2";
import { isAppUpdateAnnounceEnabled } from "@/lib/app-update-announce";
import { isTowerIrregularGrantsEnabled } from "@/lib/tower-irregular-rules";

export const metadata = pageMetadata("Admin");

function isAdminTabKey(value: string | undefined): value is AdminTabKey {
  return !!value && (ADMIN_TAB_KEYS as string[]).includes(value);
}

/**
 * Hub d'administration (PR 8/9) — remplace les 4 pages individuelles
 * (`/admin/messages`, `/admin/superlatifs`, `/admin/badges`,
 * `/admin/jeux-stats`) qui devenaient longues à scroller séparément
 * (30+ messages avec les 7 catégories actives). Onglet piloté par
 * `?tab=`, pas de sous-route : les anciennes URLs redirigent ici
 * (`permanentRedirect`, voir les fichiers `page.tsx` correspondants).
 */
export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; r?: string; q?: string; u?: string; revoke?: string }>;
}) {
  const user = await requireAdmin();
  // Non-admin : 404, jamais une redirection qui confirmerait l'existence de /admin.
  if (!user) notFound();

  const { tab: tabRaw, r, q, u, revoke } = await searchParams;
  const communitiesEnabled = isCommunityAdminEnabled();
  // Onglet « Communautés » : absent (retour à « Messages ») tant que le drapeau est éteint.
  const tab: AdminTabKey =
    isAdminTabKey(tabRaw) && (communitiesEnabled || tabRaw !== "communautes") ? tabRaw : "messages";

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <div>
        <h1 className="text-xl font-semibold text-foreground sm:text-2xl">
          Administration
        </h1>
        <p className="mt-1 text-sm text-muted">
          Réservé aux admins du groupe.
        </p>
        <Link href="/admin/journal" className="mt-2 mr-4 inline-block text-sm font-medium text-accent hover:underline">
          Journal des opérations sensibles →
        </Link>
        {isCardTradesActive() && (
          <Link href="/admin/echanges" className="mt-2 mr-4 inline-block text-sm font-medium text-accent hover:underline">
            Échanges de cartes signalés →
          </Link>
        )}
        {isDiscordPlayEnabled() && (
          <Link href="/admin/jeux-discord" className="mt-2 mr-4 inline-block text-sm font-medium text-accent hover:underline">
            Jeux vus sur Discord →
          </Link>
        )}
        <Link href="/admin/erreurs" className="mt-2 mr-4 inline-block text-sm font-medium text-accent hover:underline">
          Erreurs serveur →
        </Link>
        <Link href="/admin/roles-de-jeu" className="mt-2 mr-4 inline-block text-sm font-medium text-accent hover:underline">
          Rôles de jeu Discord →
        </Link>
        {/* Pages d’administration livrées sans lien d’accès avant l’audit du 23/11 : état technique, grade Irregular. */}
        <Link href="/admin/sante" className="mt-2 mr-4 inline-block text-sm font-medium text-accent hover:underline">
          État technique →
        </Link>
        {isAppUpdateAnnounceEnabled() && (
          <Link href="/admin/nouveautes" className="mt-2 mr-4 inline-block text-sm font-medium text-accent hover:underline">
            Annoncer les nouveautés →
          </Link>
        )}
        {isTowerIrregularGrantsEnabled() && (
          <Link href="/admin/tower-irregular" className="mt-2 mr-4 inline-block text-sm font-medium text-accent hover:underline">
            Grade Irregular →
          </Link>
        )}
        {rankRolesEnabled() && (
          <Link href="/admin/roles-discord" className="mt-2 mr-4 inline-block text-sm font-medium text-accent hover:underline">
            Rangs et grades sur Discord →
          </Link>
        )}
        {adminDashboardV2Enabled() && (
          <Link href="/admin/tableau-de-bord" className="mt-2 mr-4 inline-block text-sm font-medium text-accent hover:underline">
            Tableau de bord staff →
          </Link>
        )}
        {isVoicePresenceEnabled() && (
          <Link href="/admin/voice-presence" className="mt-2 inline-block text-sm font-medium text-accent hover:underline">
            Consulter les durées vocales →
          </Link>
        )}
      </div>

      <AdminTabs active={tab} showCommunities={communitiesEnabled} />

      {tab === "messages" && <MessagesTab />}
      {tab === "superlatifs" && <SuperlativesTab />}
      {tab === "badges" && <BadgesTab />}
      {tab === "joueurs" && <PlayersTab adminId={user.id} query={q} playerId={u} />}
      {tab === "jeux-stats" && <JeuxStatsTab />}
      {tab === "reglages" && <ReglagesTab revoke={revoke} />}
      {tab === "confidentialite" && <ConfidentialiteTab userId={user.id} />}
      {tab === "nettoyage" && <NettoyageTab userId={user.id} />}
      {tab === "communautes" && <CommunitiesTab result={r} />}
    </div>
  );
}
