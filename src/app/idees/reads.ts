import "server-only";
import { isIdeaBoxEnabled } from "@/lib/idea-box/config";
import type { IdeaSort } from "@/lib/idea-box/rules";
import { listIdeas, type IdeaList } from "@/lib/idea-box/service";
import { readAsMember, type ScreenState } from "@/lib/session-member";

export type IdeasScreen = IdeaList;

/** Idées du serveur actif, vues par le membre connecté. */
export async function getIdeasScreen(sort: IdeaSort, page: number, focusId?: string): Promise<ScreenState<IdeasScreen>> {
  return readAsMember(isIdeaBoxEnabled(), async (member) => {
    const result = await listIdeas(member, sort, page, focusId);
    return typeof result === "string" ? null : result;
  });
}
