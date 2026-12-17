import { describe, expect, it } from "vitest";
import { hasUnseenWhatsNew, nextWhatsNewSeenAt } from "./home-whats-new-seen";

describe("hasUnseenWhatsNew", () => {
  it("rien à montrer sans nouveauté", () => {
    expect(hasUnseenWhatsNew(null, null)).toBe(false);
    expect(hasUnseenWhatsNew(null, "2026-01-01T00:00:00.000Z")).toBe(false);
  });

  it("jamais consulté : la pastille apparaît dès qu'il y a une nouveauté", () => {
    expect(hasUnseenWhatsNew("2026-01-01T00:00:00.000Z", null)).toBe(true);
  });

  it("nouveauté plus récente que la dernière consultation : pastille visible", () => {
    expect(hasUnseenWhatsNew("2026-01-02T00:00:00.000Z", "2026-01-01T00:00:00.000Z")).toBe(true);
  });

  it("dernière consultation après ou égale à la nouveauté : pastille masquée", () => {
    expect(hasUnseenWhatsNew("2026-01-01T00:00:00.000Z", "2026-01-02T00:00:00.000Z")).toBe(false);
    expect(hasUnseenWhatsNew("2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z")).toBe(false);
  });

  it("valeur de consultation corrompue (localStorage altéré) : traitée comme jamais vue", () => {
    expect(hasUnseenWhatsNew("2026-01-01T00:00:00.000Z", "pas-une-date")).toBe(true);
  });
});

describe("nextWhatsNewSeenAt", () => {
  it("sans valeur précédente, prend la nouveauté la plus récente", () => {
    expect(nextWhatsNewSeenAt("2026-01-02T00:00:00.000Z", null)).toBe("2026-01-02T00:00:00.000Z");
  });

  it("ne revient jamais en arrière dans le temps", () => {
    expect(nextWhatsNewSeenAt("2026-01-01T00:00:00.000Z", "2026-01-05T00:00:00.000Z")).toBe("2026-01-05T00:00:00.000Z");
  });

  it("avance quand la nouveauté est plus récente que la dernière consultation", () => {
    expect(nextWhatsNewSeenAt("2026-01-10T00:00:00.000Z", "2026-01-05T00:00:00.000Z")).toBe("2026-01-10T00:00:00.000Z");
  });
});
