import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ context: vi.fn(), candidates: vi.fn() }));
vi.mock("@/lib/projects", () => ({ listProjectAutocompleteCandidates: mocks.candidates }));
vi.mock("@/lib/discord-project-command", () => ({ resolveProjectCommandContext: mocks.context }));
import { buildProjectAutocompleteResponse } from "./discord-project-autocomplete";

const body = (subcommand: string, value: string, focused = true) => ({
  type: 4, application_id: "123456789012345678", guild_id: "234567890123456789", member: { user: { id: "345678901234567890" } },
  data: { name: "projet", options: [{ name: subcommand, options: [{ name: "projet", value, focused }] }] },
});
const now = () => String(Date.now() / 1000);
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DISCORD_CLIENT_ID", "123456789012345678");
  mocks.context.mockResolvedValue({ ok: true, userId: "user-1", communityId: "community-1" });
  mocks.candidates.mockResolvedValue(Array.from({ length: 30 }, (_, index) => ({ id: `project-${index}`, name: `Projet ${index}`, gameName: null, maxEntries: 10, acceptedCount: index })));
});
afterEach(() => vi.unstubAllEnvs());

describe("autocomplétion /projet", () => {
  it.each(["voir", "rejoindre", "quitter"] as const)("route uniquement les options du sous-commande éligibles : %s", async (subcommand) => {
    const result = await buildProjectAutocompleteResponse(body(subcommand, "Projet 201"), now());
    expect(result.status).toBe(200);
    expect(mocks.candidates).toHaveBeenCalledWith("user-1", "community-1", subcommand, "Projet 201");
    expect((result.body as { data: { choices: unknown[] } }).data.choices).toHaveLength(25);
  });

  it("refuse une autre application et une sous-commande sans option de projet", async () => {
    const otherApp = body("voir", "");
    otherApp.application_id = "987654321098765432";
    expect(await buildProjectAutocompleteResponse(otherApp, now())).toMatchObject({ status: 400 });
    expect(await buildProjectAutocompleteResponse(body("liste", ""), now())).toMatchObject({ status: 400 });
    expect(mocks.candidates).not.toHaveBeenCalled();
  });
});
