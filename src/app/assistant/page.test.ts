import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/assistant/AssistantView", () => ({ AssistantView: () => null }));
vi.mock("@/lib/assistant/config", () => ({ isAssistantEnabled: () => true }));
vi.mock("@/lib/assistant/service", () => ({ listAssistantGames: async () => [] }));
vi.mock("@/lib/community-channels", () => ({ pickCreationCommunityId: async () => "c1" }));
vi.mock("@/lib/community-isolation", () => ({ resolveActiveCommunityId: async () => "c1" }));
vi.mock("@/lib/community-picker", () => ({ requireCommunityChosen: async () => undefined }));
vi.mock("@/lib/community-teams", () => ({ listMemberCommunityTeamOptions: async () => [] }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => ({ id: "u1" }) }));
vi.mock("@/lib/default-community", () => ({ getDefaultCommunityId: async () => "c1" }));
vi.mock("@/lib/prisma", () => ({ prisma: { tag: { findMany: async () => [] } } }));
vi.mock("@/lib/session-audience", () => ({ listSessionAudienceCandidates: async () => [] }));

import AssistantPage from "./page";

const keyFor = async (params: Record<string, string>) => (await AssistantPage({ searchParams: Promise.resolve(params) })).key;

describe("page /assistant", () => {
  it("un brouillon arrivé par l'adresse remonte la vue : sinon « Préparer une soirée » ne change rien (#1106)", async () => {
    const empty = await keyFor({});
    const prefilled = await keyFor({ soiree: "1", jeu: "g1" });
    expect(prefilled).not.toBe(empty);
    expect(await keyFor({ soiree: "1", jeu: "g1", n: "2" })).not.toBe(prefilled);
  });
});
