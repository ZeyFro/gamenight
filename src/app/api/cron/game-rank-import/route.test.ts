import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ verify: vi.fn(), enabled: vi.fn(), findMany: vi.fn(), update: vi.fn(), importRanks: vi.fn() }));
vi.mock("@/lib/cron-auth", () => ({ verifyCronRequest: mocks.verify }));
vi.mock("@/lib/game-rank-import", () => ({ isGameRankImportEnabled: mocks.enabled, importRanksForUser: mocks.importRanks }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findMany: mocks.findMany, update: mocks.update } } }));

import { GET } from "./route";

const request = () => new Request("https://example.test/api/cron/game-rank-import");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.verify.mockReturnValue({ ok: true });
  mocks.enabled.mockReturnValue(false);
  mocks.findMany.mockResolvedValue([]);
  mocks.update.mockResolvedValue({});
  mocks.importRanks.mockResolvedValue({ imported: 2, skipped: null });
});

describe("cron C102", () => {
  it("répond sans lire les comptes tant que l’interrupteur est éteint", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ enabled: false, imported: 0 });
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("refuse une requête cron non autorisée", async () => {
    mocks.verify.mockReturnValue({ ok: false, status: 401 });
    expect((await GET(request())).status).toBe(401);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("importe seulement les comptes déjà déclarés quand l’interrupteur est actif", async () => {
    mocks.enabled.mockReturnValue(true);
    mocks.findMany.mockResolvedValue([{ id: "u1", riotId: "Player#EUW", faceitNickname: null, hypixelUsername: null, steamId64: null, steamPlayXpEnabled: false }]);
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ enabled: true, total: 1, processed: 1, imported: 2, failed: 0 });
    expect(mocks.findMany.mock.calls[0][0]).toMatchObject({
      where: { OR: [{ riotId: { not: null } }, { faceitNickname: { not: null } }, { hypixelUsername: { not: null } }, { steamId64: { not: null }, steamPlayXpEnabled: true }] },
      select: { steamPlayXpEnabled: true },
    });
    expect(mocks.importRanks.mock.calls[0][0]).toMatchObject({ id: "u1" });
  });
});
