import Activity from "./activity";
import { pageMetadata } from "@/lib/page-title";

export const metadata = pageMetadata("Activité Discord");
export const dynamic = "force-dynamic";

export default function DiscordActivityPage() {
  if (process.env.DISCORD_GAME_VOTE_ACTIVITY_ENABLED !== "true") return <main className="mx-auto max-w-xl p-8">Cette activité GameNight est désactivée.</main>;
  return <Activity />;
}
