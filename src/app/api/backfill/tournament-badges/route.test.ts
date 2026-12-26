import { beforeEach, describe, expect, it, vi } from "vitest";

const backfill = vi.hoisted(() => vi.fn());
vi.mock("@/lib/backfill-badges", () => ({ backfillTournamentBadges: backfill }));

import { POST } from "./route";

const call = (query = "", authorization = "Bearer s3cret") =>
  POST(new Request(`https://example.test/api/backfill/tournament-badges${query}`, { method: "POST", headers: { authorization } }));

describe("/api/backfill/tournament-badges", () => {
  beforeEach(() => {
    backfill.mockReset().mockResolvedValue({ missing: 2 });
    vi.stubEnv("CRON_SECRET", "s3cret");
  });

  it("essai par défaut ; seule la valeur exacte `execute=true` écrit", async () => {
    for (const query of ["", "?execute=", "?execute=1", "?execute=TRUE"]) await call(query);
    expect(backfill.mock.calls).toEqual(Array(4).fill([{ execute: false }]));
    expect(await (await call("?execute=true")).json()).toEqual({ missing: 2 });
    expect(backfill).toHaveBeenLastCalledWith({ execute: true });
  });

  it("mauvais secret : 401 ; secret absent du serveur : 503 ; rien lancé", async () => {
    expect((await call("?execute=true", "Bearer nope")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("?execute=true")).status).toBe(503);
    expect(backfill).not.toHaveBeenCalled();
  });
});
