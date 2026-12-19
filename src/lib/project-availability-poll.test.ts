import { describe, expect, it } from "vitest";
import { summarizeProjectPoll } from "./project-availability-poll";

const slot = (id: string, iso: string, users: string[]) => ({ id, start: new Date(iso), responses: users.map((userId) => ({ userId })) });

describe("summarizeProjectPoll", () => {
  it("compte les répondants distincts, pas les réponses, et accorde « réponse »", () => {
    const base = { id: "p", title: "Vendredi ?", status: "OPEN" as const, chosenSlotId: null };
    const none = summarizeProjectPoll({ ...base, slots: [slot("a", "2027-01-08T20:00:00Z", [])] });
    expect(none.responseCount).toBe(0);
    expect(none.responseLabel).toBe("0 réponse");
    const one = summarizeProjectPoll({ ...base, slots: [slot("a", "2027-01-08T20:00:00Z", ["u1"]), slot("b", "2027-01-09T20:00:00Z", ["u1"])] });
    expect(one.responseLabel).toBe("1 réponse");
    const two = summarizeProjectPoll({ ...base, slots: [slot("a", "2027-01-08T20:00:00Z", ["u1", "u2"]), slot("b", "2027-01-09T20:00:00Z", ["u1"])] });
    expect(two.responseLabel).toBe("2 réponses");
  });

  it("statut, tri chronologique, format français et créneau retenu", () => {
    const summary = summarizeProjectPoll({
      id: "p", title: "T", status: "CLOSED", chosenSlotId: "b",
      slots: [slot("b", "2027-01-09T21:30:00Z", []), slot("a", "2027-01-08T20:00:00Z", [])],
    });
    expect(summary.statusLabel).toBe("Sondage clos");
    expect(summary.slots.map((s) => s.id)).toEqual(["a", "b"]);
    expect(summary.slots[0].label).toMatch(/^vendredi 8 janvier.* 20:00$/); // séparateur « à » ou « , » selon l'ICU de Node
    expect(summary.slots[1].chosen).toBe(true);
    expect(summarizeProjectPoll({ id: "p", title: "T", status: "OPEN", chosenSlotId: null, slots: [] }).statusLabel).toBe("Sondage ouvert");
  });
});
