import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const ID = "123456789012345678";
const request = (origin: string | null) =>
  new Request("https://gamenight.example/api/discord/activity/auth", {
    method: "POST",
    headers: { "content-type": "application/json", ...(origin === null ? {} : { origin }) },
    body: JSON.stringify({ code: "abc" }),
  });

describe("POST /api/discord/activity/auth : contrôle d'origine", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubEnv("DISCORD_GAME_VOTE_ACTIVITY_ENABLED", "true");
    vi.stubEnv("DISCORD_CLIENT_ID", ID);
    vi.stubEnv("DISCORD_CLIENT_SECRET", "secret-de-test");
    vi.stubEnv("DISCORD_ACTIVITY_REDIRECT_URI", "https://gamenight.example/discord/activity");
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response("{}", { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it.each([
    ["l'application elle-même", "https://gamenight.example"],
    ["le sous-domaine discordsays de l'application (Activity)", `https://${ID}.discordsays.com`],
  ])("accepte : %s (la requête atteint l'échange du code Discord, mocké)", async (_label, origin) => {
    const response = await POST(request(origin));
    expect(response.status).toBe(401); // refus de Discord (mock), donc le contrôle d'origine est passé
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["absente", null],
    ["hôte étranger", "https://evil.com"],
    ["faux discordsays", "https://evil.com/.discordsays.com"],
    ["http", `http://${ID}.discordsays.com`],
    ["imbriqué", `https://evil.${ID}.discordsays.com`],
    ["autre application", "https://999999999999999999.discordsays.com"],
  ])("refuse en 403 sans appeler Discord : %s", async (_label, origin) => {
    const response = await POST(request(origin));
    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
