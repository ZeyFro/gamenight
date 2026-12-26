// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { act, fireEvent } from "@testing-library/react";
vi.mock("@/app/sessions/actions/suggest-slots", () => ({ suggestSessionSlotsAction: vi.fn() }));
import { SessionCreateFields } from "./SessionCreateFields";

const potes = ["a", "b", "c"].map((id) => ({ id, discordName: id.toUpperCase(), discordAvatar: null, color: "#ffffff", tagIds: [] }));
const node = () => <form><SessionCreateFields teamOptions={[{ id: "fam", name: "Famille", memberIds: ["a"] }]} visibilityEnabled preselectedGame={null} potes={potes} tagOptions={[]} minDate="2026-10-08" /></form>;

async function hydrate(before: (get: <T extends Element>(selector: string) => T) => void) {
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(node());
  const get = <T extends Element>(selector: string) => container.querySelector<T>(selector)!;
  before(get);
  const root = await act(async () => hydrateRoot(container, node(), { onRecoverableError: () => {} }));
  return { get, data: () => new FormData(get<HTMLFormElement>("form")), done: async () => { await act(async () => root.unmount()); container.remove(); } };
}
const guest = (id: string) => `input[name=notifyUserId][value=${id}]`;

it("invités, visibilité, répétition et rappels choisis avant le chargement survivent", async () => {
  const view = await hydrate((get) => {
    get<HTMLInputElement>(guest("b")).checked = true;
    get<HTMLSelectElement>("[name=visibility]").value = "PUBLIC";
    get<HTMLSelectElement>("[name=recurrence]").value = "weekly";
    get<HTMLInputElement>("input[name=reminderPreset]:not(:checked)").checked = true;
  });
  const reminders = view.data().getAll("reminderPreset").length;
  // Un rendu ultérieur réécrivait chaque champ avec son état d'origine.
  await act(async () => { fireEvent.change(view.get("#session-time"), { target: { value: "20:30" } }); });
  await act(async () => { fireEvent.click(view.get(guest("c"))); });
  expect(view.data().getAll("notifyUserId")).toEqual(["b", "c"]);
  expect(view.data().get("visibility")).toBe("PUBLIC");
  expect(view.data().get("recurrence")).toBe("weekly");
  expect(view.data().getAll("reminderPreset")).toHaveLength(reminders);
  expect(reminders).toBeGreaterThan(1);
  await view.done();
});

it("une famille choisie avant le chargement coche ses membres et garde la date et les cases", async () => {
  const view = await hydrate((get) => {
    get<HTMLInputElement>("#session-date").value = "2026-10-15";
    get<HTMLInputElement>(guest("c")).checked = true;
    get<HTMLSelectElement>("[name=communityTeamId]").value = "fam";
  });
  expect(view.data().get("communityTeamId")).toBe("fam");
  expect(view.data().get("date")).toBe("2026-10-15");
  expect(view.data().getAll("notifyUserId")).toEqual(["a", "c"]);
  await view.done();
});

it("choisir une famille après le chargement ne vide plus la date ni l'heure", async () => {
  const view = await hydrate(() => {});
  await act(async () => { fireEvent.change(view.get("#session-date"), { target: { value: "2026-10-15" } }); });
  await act(async () => { fireEvent.change(view.get("#session-time"), { target: { value: "20:30" } }); });
  await act(async () => { fireEvent.change(view.get("[name=communityTeamId]"), { target: { value: "fam" } }); });
  expect(view.data().get("date")).toBe("2026-10-15");
  expect(view.data().get("time")).toBe("20:30");
  expect(view.data().getAll("notifyUserId")).toEqual(["a"]);
  await view.done();
});
