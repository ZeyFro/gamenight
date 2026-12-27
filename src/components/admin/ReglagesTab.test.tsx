import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/** #1205 : seul un vrai « Forcer la reconnexion » est daté, à l'heure de Paris. */
const mocks = vi.hoisted(() => ({ log: vi.fn(), user: vi.fn(async () => ({ forceReloginAt: new Date("2026-06-01T08:00:00Z") })) }));
vi.mock("@/lib/prisma", () => ({ prisma: { sensitiveOperationLog: { findFirst: mocks.log }, user: { findFirst: mocks.user } } }));
vi.mock("@/components/admin/ForceReloginCard", () => ({ ForceReloginCard: ({ lastTriggeredLabel }: { lastTriggeredLabel: string | null }) => <p>{lastTriggeredLabel ?? "jamais"}</p> }));
vi.mock("@/app/admin/reglages/actions", () => ({ revokeAdminAction: vi.fn() }));
import { ReglagesTab } from "./ReglagesTab";

describe("Réglages : dernier déclenchement", () => {
  it("rien tant que personne n'a forcé la reconnexion, même si un compte a été coupé", async () => {
    mocks.log.mockResolvedValue(null);
    expect(renderToStaticMarkup(await ReglagesTab())).toContain("<p>jamais</p>");
    expect(mocks.log).toHaveBeenCalledWith(expect.objectContaining({ where: { action: "auth.force_relogin", outcome: "ok" } }));
  });

  it("affiche l'heure de Paris du vrai déclenchement", async () => {
    mocks.log.mockResolvedValue({ createdAt: new Date("2026-12-26T19:16:00Z") });
    expect(renderToStaticMarkup(await ReglagesTab())).toContain("samedi 26 décembre à 20:16");
  });
});
