// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
vi.mock("@/app/sessions/actions/suggest-slots", () => ({ suggestSessionSlotsAction: vi.fn() }));
import { AdvancedOptions } from "./AdvancedOptions";
import { SessionCreateFields, isAdvancedCreateError } from "./SessionCreateFields";
import { VALIDATION_ERROR_KEY } from "@/lib/validations";

afterEach(cleanup);

const potes = [{ id: "a", discordName: "Alice", discordAvatar: null, color: "#ffffff", tagIds: [] }];
const game = { id: "g1", name: "Valheim", jumpscares: null, motionSickness: null, textLanguages: null, audioLanguages: null, warningsUpdatedAt: null };

function setup(props: Partial<React.ComponentProps<typeof SessionCreateFields>> = {}) {
  const view = render(
    <form>
      <SessionCreateFields teamOptions={[]} visibilityEnabled preselectedGame={null} potes={potes} tagOptions={[]} minDate="2026-01-01" prefillDate="2026-12-12" prefillTime="20:30" {...props} />
      <button type="submit">Créer</button>
    </form>,
  );
  const details = screen.getByTestId("advanced-options") as HTMLDetailsElement;
  const form = view.container.querySelector("form")!;
  return { details, form };
}

it("les options avancées sont repliées par défaut dans un <details> natif", () => {
  const { details } = setup();
  expect(details.tagName).toBe("DETAILS");
  expect(details.open).toBe(false);
  expect(details.querySelector("summary")?.textContent).toContain("Options avancées");
});

it("les champs rapides (jeu présélectionné, date, heure, invités) sont hors des options avancées", () => {
  const { details, form } = setup({ preselectedGame: game });
  const outside = (el: Element | null) => !!el && !details.contains(el);
  expect(outside(form.querySelector('input[name="gameId"]'))).toBe(true);
  expect(outside(form.querySelector('input[name="date"]'))).toBe(true);
  expect(outside(form.querySelector('input[name="time"]'))).toBe(true);
  expect(outside(form.querySelector('input[name="notifyUserId"]'))).toBe(true);
  for (const name of ["name", "recurrence", "deadlineOffset", "deadlineDate", "deadlineTime", "reminderPreset", "customReminderMessage"]) {
    const el = form.querySelector(`[name="${name}"]`);
    expect(el, name).not.toBeNull();
    expect(details.contains(el), name).toBe(true);
  }
  expect(details.contains(form.querySelector('[name="visibility"]'))).toBe(true);
});

it("sans ouvrir les options avancées, les valeurs postées sont les valeurs par défaut d'avant", () => {
  const { form } = setup();
  const data = new FormData(form);
  expect(data.get("date")).toBe("2026-12-12");
  expect(data.get("time")).toBe("20:30");
  expect(data.getAll("notifyUserId")).toEqual([]);
  expect(data.get("name")).toBe("");
  expect(data.get("visibility")).toBe("PRIVATE");
  expect(data.get("recurrence")).toBe("");
  expect(data.has("recurrenceCount")).toBe(false);
  expect(data.get("deadlineOffset")).toBe("6");
  expect(data.get("deadlineDate")).toBe("");
  expect(data.get("deadlineTime")).toBe("");
  expect(data.getAll("reminderPreset")).toEqual(["1440", "120"]);
  expect(data.get("customReminderMessage")).toBe("");
});

it("préremplit seulement le membre autorisé transmis depuis Potes", () => {
  const { form } = setup({ initialGuestIds: ["a"] });
  expect(new FormData(form).getAll("notifyUserId")).toEqual(["a"]);
});

it("ignore un destinataire périmé ou absent de la communauté courante", () => {
  const { form } = setup({ initialGuestIds: ["ancien-membre"] });
  expect(new FormData(form).getAll("notifyUserId")).toEqual([]);
});

it("la visibilité et l'équipe n'apparaissent que si elles existaient avant", () => {
  const { form } = setup({ visibilityEnabled: false, teamOptions: [{ id: "t1", name: "Team", memberIds: ["a"] }] });
  expect(form.querySelector('[name="visibility"]')).toBeNull();
  expect(new FormData(form).get("communityTeamId")).toBe("");
});

it("garde l'équipe et la visibilité dans les options avancées, avec un résumé visible", () => {
  const { details, form } = setup({ teamOptions: [{ id: "t1", name: "Team", memberIds: ["a"] }] });
  expect(details.contains(form.querySelector('[name="communityTeamId"]'))).toBe(true);
  const visibility = form.querySelector<HTMLSelectElement>('[name="visibility"]')!;
  expect(details.contains(visibility)).toBe(true);
  expect(screen.getByText("Privée · 0 invités")).toBeTruthy();
  fireEvent.change(visibility, { target: { value: "PUBLIC" } });
  expect(screen.getByText("Publique · 0 invités")).toBeTruthy();
});

it("propose les membres de l’équipe comme invités et laisse le capitaine confirmer à la création", () => {
  const teamMembers = Array.from({ length: 10 }, (_, index) => ({ id: `m${index}`, discordName: `Membre ${index}`, discordAvatar: null, color: "#ffffff", tagIds: [] }));
  const { form } = setup({ potes: teamMembers, teamOptions: [{ id: "t1", name: "Team", memberIds: teamMembers.map(({ id }) => id) }] });
  fireEvent.change(form.querySelector('[name="communityTeamId"]')!, { target: { value: "t1" } });
  expect(form.querySelectorAll('input[name="notifyUserId"]')).toHaveLength(10);
  expect(Array.from(form.querySelectorAll<HTMLInputElement>('input[name="notifyUserId"]')).every((input) => input.checked)).toBe(true);
  expect(new FormData(form).getAll("notifyUserId")).toEqual(teamMembers.map(({ id }) => id));
  expect(screen.getByText(/confirme l’invitation des membres cochés/i)).toBeTruthy();
  fireEvent.click(form.querySelector('input[name="notifyUserId"]')!);
  expect(new FormData(form).getAll("notifyUserId")).toEqual(teamMembers.slice(1).map(({ id }) => id));
});

it("une erreur serveur sur une option avancée ouvre la section ; les autres non", () => {
  expect(setup({ error: "deadline_apres_session" }).details.open).toBe(true);
  cleanup();
  expect(setup({ error: VALIDATION_ERROR_KEY }).details.open).toBe(true);
  cleanup();
  expect(setup({ error: "session_trop_proche" }).details.open).toBe(false);
  expect(isAdvancedCreateError(undefined)).toBe(false);
  expect(isAdvancedCreateError("rate_limited")).toBe(false);
});

it("un champ avancé refusé par le navigateur ouvre la section", () => {
  const { details } = setup();
  const input = details.querySelector('input[name="name"]')!;
  fireEvent(input, new Event("invalid", { bubbles: false, cancelable: true }));
  expect(details.open).toBe(true);
});

it("AdvancedOptions suit l'ouverture et la fermeture faites par l'utilisateur", () => {
  render(<AdvancedOptions><input name="x" /></AdvancedOptions>);
  const details = screen.getByTestId("advanced-options") as HTMLDetailsElement;
  expect(details.open).toBe(false);
  details.open = true;
  fireEvent(details, new Event("toggle"));
  expect(details.open).toBe(true);
  details.open = false;
  fireEvent(details, new Event("toggle"));
  expect(details.open).toBe(false);
});

it("A29 : seul le filtre Équipe est avancé et il met à jour les invités du formulaire rapide", () => {
  const { details, form } = setup({ potes: [{ ...potes[0], isTeammate: true }, { ...potes[0], id: "b", discordName: "Bob" }] });
  for (const label of ["Mes potes", "Serveur", "✦ Trouver le bon créneau"]) {
    expect(details.contains(screen.getByText(label))).toBe(false);
  }
  const team = screen.getByText("Famille");
  expect(details.contains(team)).toBe(true);
  details.open = true;
  fireEvent.click(team);
  expect(new FormData(form).getAll("notifyUserId")).toEqual(["a"]);
});
