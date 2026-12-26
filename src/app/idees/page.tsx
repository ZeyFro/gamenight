import { notFound, redirect } from "next/navigation";
import { V6Ideas } from "@/components/v6/V6Ideas";
import { getCurrentUser } from "@/lib/current-user";
import { isIdeaBoxEnabled } from "@/lib/idea-box/config";
import { pageMetadata } from "@/lib/page-title";
import { isV6Enabled } from "@/lib/v6";
import { getIdeasScreen } from "./reads";

export const metadata = pageMetadata("Boîte à idées");

/** Écran V6 seulement : sans le cadre V6, la page reste introuvable. */
export default async function IdeasPage({ searchParams }: { searchParams: Promise<{ tri?: string | string[]; page?: string | string[]; idee?: string | string[] }> }) {
  if (!isIdeaBoxEnabled() || !isV6Enabled()) notFound();
  if (!(await getCurrentUser())) redirect("/");
  const query = await searchParams;
  const sort = query.tri === "recentes" ? "recent" : "top";
  const wanted = Number(query.page);
  const page = Number.isInteger(wanted) && wanted > 0 && wanted <= 1_000 ? wanted : 1;
  const focusId = typeof query.idee === "string" && query.idee.length > 0 && query.idee.length <= 64 ? query.idee : undefined;
  const screen = await getIdeasScreen(sort, page, focusId);
  if (screen.state !== "ok") redirect("/");
  return <V6Ideas screen={screen} sort={sort} page={page} />;
}
