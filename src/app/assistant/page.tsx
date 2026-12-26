import { notFound, redirect } from "next/navigation";
import { AssistantView } from "@/components/assistant/AssistantView";
import { isAssistantEnabled } from "@/lib/assistant/config";
import { readAssistantPrefill } from "@/lib/assistant/links";
import type { SessionDraft } from "@/lib/assistant/parse";
import { listAssistantGames } from "@/lib/assistant/service";
import { pickCreationCommunityId } from "@/lib/community-channels";
import { resolveActiveCommunityId } from "@/lib/community-isolation";
import { requireCommunityChosen } from "@/lib/community-picker";
import { listMemberCommunityTeamOptions } from "@/lib/community-teams";
import { getCurrentUser } from "@/lib/current-user";
import { getDefaultCommunityId } from "@/lib/default-community";
import { pageMetadata } from "@/lib/page-title";
import { prisma } from "@/lib/prisma";
import { listSessionAudienceCandidates } from "@/lib/session-audience";
import { sessionVisibilityEnabled } from "@/lib/session-visibility";
import { tagColor } from "@/lib/tags";
import { todayDateOnly, toDateInputValue } from "@/lib/wallclock";

export const metadata = pageMetadata("Assistant");

export default async function AssistantPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!isAssistantEnabled()) notFound();
  const user = await getCurrentUser();
  if (!user) redirect("/");
  await requireCommunityChosen(user.id, "/assistant");
  const communityId = await resolveActiveCommunityId(user.id);
  if (!communityId) redirect("/");

  const [games, potes, tags, teamOptions, params] = await Promise.all([
    listAssistantGames(user.id, communityId),
    listSessionAudienceCandidates(user.id),
    prisma.tag.findMany({ orderBy: { name: "asc" } }),
    pickCreationCommunityId(user.id).then(async (id) => listMemberCommunityTeamOptions(user.id, id ?? await getDefaultCommunityId())),
    searchParams,
  ]);
  const minDate = toDateInputValue(todayDateOnly());
  const prefill = readAssistantPrefill(params);
  let draft: SessionDraft | null = null;
  // Un lien fait pour un autre serveur n'ouvre aucun formulaire : la soirée serait créée au mauvais endroit.
  const wrongServer = Boolean(prefill?.communityId && prefill.communityId !== communityId);
  if (prefill && !wrongServer) {
    // Le lien ne donne aucun droit : ce qui n'est pas (ou plus) visible ici est retiré, et on le dit.
    const gameId = games.some(({ id }) => id === prefill.gameId) ? prefill.gameId : null;
    const guestIds = prefill.guestIds.filter((id) => potes.some((pote) => pote.id === id));
    const date = prefill.date && prefill.date >= minDate ? prefill.date : null;
    draft = {
      gameId, guestIds, date, time: prefill.time, questions: [],
      notes: [
        ...(prefill.gameId && !gameId ? ["Le jeu demandé n’est pas dans les bibliothèques de ce serveur."] : []),
        ...(guestIds.length < prefill.guestIds.length ? ["Un ou plusieurs invités demandés ne sont pas dans ce serveur."] : []),
        ...(prefill.date && !date ? ["La date demandée est passée. Choisis-en une autre."] : []),
      ],
    };
  }

  return <AssistantView
    // « Préparer une soirée » reste sur la même page : sans clé liée à l'adresse, la vue garde l'ancienne réponse (#1106).
    key={`${communityId}:${JSON.stringify(params)}`}
    initialDraft={draft}
    initialError={wrongServer ? "Cette demande vient d’un autre serveur que celui affiché ici. Change de serveur, puis rouvre le lien." : null}
    form={{ games, potes, teamOptions, minDate, visibilityEnabled: sessionVisibilityEnabled(), tagOptions: tags.map(({ id, name }) => ({ id, name, color: tagColor(name) })) }}
  />;
}
