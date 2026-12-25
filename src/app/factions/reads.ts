import "server-only";
import { isFactionWarEnabled } from "@/lib/faction-war/config";
import { readFactionWar, type FactionWarScreen } from "@/lib/faction-war/service";
import { readAsMember, type ScreenState } from "@/lib/session-member";

/** Guerre des factions vue par le membre connecté, dans sa communauté active. */
export async function getFactionWarScreen(): Promise<ScreenState<FactionWarScreen>> {
  return readAsMember(isFactionWarEnabled(), (member) => readFactionWar(member));
}
