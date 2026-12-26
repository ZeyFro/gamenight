import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { notificationHref } from "./notifications";

const notice = (relatedSessionId: string | null) => ({ type: "IDEA_STATUS" as const, relatedSessionId, relatedBadgeId: null, relatedGameId: null });

describe("notification « Ton idée a avancé »", () => {
  beforeEach(() => { for (const name of ["IDEA_BOX_ENABLED", "V6_ENABLED", "NEW_DESIGN_ENABLED"]) vi.stubEnv(name, "true"); });
  afterEach(() => vi.unstubAllEnvs());

  it("ouvre l'idée concernée, ou la liste pour une notification plus ancienne", () => {
    expect(notificationHref(notice("i1"))).toBe("/idees?idee=i1");
    expect(notificationHref(notice(null))).toBe("/idees");
  });

  it.each(["IDEA_BOX_ENABLED", "V6_ENABLED"])("%s éteint : aucun lien, plutôt qu'une page introuvable", (name) => {
    vi.stubEnv(name, "");
    expect(notificationHref(notice("i1"))).toBeNull();
  });
});
