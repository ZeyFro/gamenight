import "server-only";
import { isSeasonPassEnabled } from "@/lib/season-pass/config";
import { readSeasonPass, type SeasonPassScreen } from "@/lib/season-pass/service";
import { readAsMember, type ScreenState } from "@/lib/session-member";

export type PassScreen = Omit<Extract<SeasonPassScreen, { state: "ok" }>, "state">;

/** Pass du membre connecté, dans sa communauté active. */
export async function getSeasonPassScreen(): Promise<ScreenState<PassScreen>> {
  return readAsMember(isSeasonPassEnabled(), async (member) => {
    const screen = await readSeasonPass(member);
    return screen.state === "ok" ? screen : null;
  });
}
