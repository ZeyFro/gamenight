import { describe, expect, it } from "vitest";
import { formatWhatsNewDate, isWhatsNewRecent } from "./home-whats-new-format";
import { dedupeWhatsNew, type WhatsNewItem } from "./home-whats-new";

const NOW = new Date("2026-12-18T12:00:00.000Z");
const ago = (h: number) => new Date(NOW.getTime() - h * 3600_000);

describe("badge Nouveau", () => {
  it("47 h : nouveau ; 49 h : non", () => {
    expect(isWhatsNewRecent(ago(47), NOW)).toBe(true);
    expect(isWhatsNewRecent(ago(49), NOW)).toBe(false);
  });
});

describe("formatWhatsNewDate", () => {
  it("relatif sous une heure et sous 24 h", () => {
    expect(formatWhatsNewDate(new Date(NOW.getTime() - 5 * 60_000), NOW)).toBe("il y a 5 min");
    expect(formatWhatsNewDate(ago(3), NOW)).toBe("il y a 3 h");
  });
  it("absolu en Europe/Paris au-delà", () => {
    expect(formatWhatsNewDate(new Date("2026-12-16T13:05:00.000Z"), NOW)).toBe("16 déc., 14:05");
  });
});

describe("dedupeWhatsNew", () => {
  const base = { title: "Soirée publique", subtitle: "Catan", href: "/sessions/s1", date: NOW };
  it("une soirée présente deux fois n'apparaît qu'une fois", () => {
    const items: WhatsNewItem[] = [
      { ...base, type: "session", id: "s1" },
      { ...base, type: "session", id: "s1" },
      { ...base, type: "session", id: "s2", href: "/sessions/s2" },
    ];
    expect(dedupeWhatsNew(items).map((i) => i.id)).toEqual(["s1", "s2"]);
  });
  it("même identifiant mais types différents : conservés", () => {
    const items: WhatsNewItem[] = [
      { ...base, type: "session", id: "x" },
      { ...base, type: "project", id: "x" },
    ];
    expect(dedupeWhatsNew(items)).toHaveLength(2);
  });
});
