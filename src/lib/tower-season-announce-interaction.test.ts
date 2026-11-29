import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ decide: vi.fn(), edit: vi.fn() }));
vi.mock("@/lib/tower-season-announce", () => ({ decideTowerSeasonAnnouncement: mocks.decide }));
vi.mock("@/lib/discord-rest", () => ({ editSetupResponse: mocks.edit }));
vi.mock("@/lib/error-log", () => ({ persistServerError: vi.fn() }));
import { DECISION_MESSAGES, handleSignedTowerSeasonInteraction } from "./tower-season-announce-interaction";
import { podiumButtonId } from "./tower-season-announce-rules";

const key = { communityId: "cmuyc0dbr0000jw06snv2eqhg", seasonStartAt: new Date("2026-11-30T23:00:00Z") };
const now = () => String(Math.floor(Date.now() / 1000));
const click = (customId: string, extra: Record<string, unknown> = {}) => ({
  type: 3, id: "1", application_id: "42", token: "jeton", user: { id: "900000000000000001" },
  data: { custom_id: customId, component_type: 2 }, ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DISCORD_CLIENT_ID", "42");
  mocks.edit.mockResolvedValue({ ok: true });
});
afterEach(() => vi.unstubAllEnvs());

describe("boutons Approuver / Refuser du podium", () => {
  it("ACK de mise à jour différée sans rien lire, puis décision et message sans boutons", async () => {
    mocks.decide.mockResolvedValue("approved");
    const out = await handleSignedTowerSeasonInteraction(click(podiumButtonId("approve", key)), now());
    expect(out).toMatchObject({ status: 200, body: { type: 6 } });
    expect(mocks.decide).not.toHaveBeenCalled();
    await (out as { runRsvp: () => Promise<void> }).runRsvp();
    expect(mocks.decide).toHaveBeenCalledWith({ decision: "approve", ...key, clickerDiscordId: "900000000000000001" });
    expect(mocks.edit).toHaveBeenCalledWith(expect.objectContaining({ content: DECISION_MESSAGES.approved, components: [] }));
  });

  it("refus relayé tel quel", async () => {
    mocks.decide.mockResolvedValue("refused");
    const out = await handleSignedTowerSeasonInteraction(click(podiumButtonId("refuse", key)), now());
    await (out as { runRsvp: () => Promise<void> }).runRsvp();
    expect(mocks.decide).toHaveBeenCalledWith(expect.objectContaining({ decision: "refuse" }));
    expect(mocks.edit).toHaveBeenCalledWith(expect.objectContaining({ content: DECISION_MESSAGES.refused }));
  });

  it("une erreur ne publie rien et le dit", async () => {
    mocks.decide.mockRejectedValue(new Error("panne"));
    const out = await handleSignedTowerSeasonInteraction(click(podiumButtonId("approve", key)), now());
    await (out as { runRsvp: () => Promise<void> }).runRsvp();
    expect(mocks.edit).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining("rien n'a été publié") }));
  });

  it.each([
    ["mauvais bouton", click("gn:hof:publish:x:1764543600000"), now()],
    ["application étrangère", click(podiumButtonId("approve", key), { application_id: "43" }), now()],
    ["horodatage ancien", click(podiumButtonId("approve", key)), String(Math.floor(Date.now() / 1000) - 3600)],
    ["sans cliqueur", click(podiumButtonId("approve", key), { user: undefined }), now()],
  ])("refuse : %s", async (_label, body, timestamp) => {
    expect(await handleSignedTowerSeasonInteraction(body, timestamp)).toEqual({ status: 400 });
    expect(mocks.decide).not.toHaveBeenCalled();
  });
});
