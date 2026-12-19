// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { NotifyRecipientsField, type NotifyRecipientCandidate } from "./NotifyRecipientsField";

const potes: NotifyRecipientCandidate[] = ["Ana", "Bob", "Cléa"].map((name, i) => ({ id: `u${i}`, discordName: name, discordAvatar: null, color: "#ffffff", tagIds: [] }));
afterEach(cleanup);
const boxes = () => screen.getAllByRole("checkbox") as HTMLInputElement[];

describe("NotifyRecipientsField : cases cochées au départ", () => {
  it("par défaut (historique) : tous les potes sont cochés", () => {
    render(<NotifyRecipientsField potes={potes} />);
    expect(boxes().map((box) => box.checked)).toEqual([true, true, true]);
    expect(screen.getByText(/\(3\/3\)/)).toBeTruthy();
  });
  it("defaultSelection « none » : personne n'est coché, on coche à la main", () => {
    render(<NotifyRecipientsField potes={potes} defaultSelection="none" />);
    expect(boxes().map((box) => box.checked)).toEqual([false, false, false]);
    expect(screen.getByText(/\(0\/3\)/)).toBeTruthy();
    fireEvent.click(boxes()[1]);
    expect(boxes().map((box) => box.checked)).toEqual([false, true, false]);
    expect(screen.getByText(/\(1\/3\)/)).toBeTruthy();
  });
  it("« Tout sélectionner » reste possible après un départ à vide", () => {
    render(<NotifyRecipientsField potes={potes} defaultSelection="none" />);
    fireEvent.click(screen.getByText("Tout sélectionner"));
    expect(boxes().every((box) => box.checked)).toBe(true);
  });
  it("defaultCheckedIds : seules les personnes listées (les amis) sont cochées, et il l'emporte sur defaultSelection", () => {
    render(<NotifyRecipientsField potes={potes} defaultSelection="all" defaultCheckedIds={["u2"]} />);
    expect(boxes().map((box) => box.checked)).toEqual([false, false, true]);
    cleanup();
    render(<NotifyRecipientsField potes={potes} defaultCheckedIds={[]} />);
    expect(boxes().map((box) => box.checked)).toEqual([false, false, false]);
  });

  it("les raccourcis amis, équipe et serveur sélectionnent explicitement leurs membres", () => {
    const scoped = [
      { ...potes[0], isFriend: true },
      { ...potes[1], isTeammate: true },
      { ...potes[2] },
    ];
    render(<NotifyRecipientsField potes={scoped} defaultCheckedIds={[]} showScopes />);
    expect(boxes().every((box) => !box.checked)).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Mes potes" }));
    expect(boxes().map((box) => box.checked)).toEqual([true, false, false]);
    fireEvent.click(screen.getByRole("button", { name: "Famille" }));
    expect(boxes().map((box) => box.checked)).toEqual([false, true, false]);
    fireEvent.click(screen.getByRole("button", { name: "Serveur" }));
    expect(boxes().every((box) => box.checked)).toBe(true);
  });
});

describe("création de soirée : personne n'est prévenu d'office, vocabulaire sans jargon", () => {
  const planning = readFileSync("src/components/sessions/SessionPlanningFields.tsx", "utf8");
  const page = readFileSync("src/components/sessions/SessionCreateFields.tsx", "utf8");
  const sessionsPage = readFileSync("src/app/sessions/page.tsx", "utf8");
  it("le formulaire de planification part de initialGuestIds (vide par défaut), jamais de tous les potes", () => {
    expect(planning).toContain("initialGuestIds = []");
    expect(planning).not.toMatch(/useState\(\(\) => potes\.map\(\(pote\) => pote\.id\)\)/);
    expect(planning).toContain("defaultCheckedIds={initialGuestIds}");
  });
  it("la page ne pré-coche personne, quel que soit l'utilisateur connecté (A13)", () => {
    // Audit du 30/11 : aucun destinataire n'est pré-coché par défaut. Une invitation
    // explicite ne peut pré-remplir que l'ami sélectionné dans la même communauté.
    expect(page).not.toContain("listFriendIds");
    expect(page).not.toContain("isFriendsEnabled");
    expect(sessionsPage).toContain("notifyUserId && potes.some((pote) => pote.id === notifyUserId) ? [notifyUserId] : []");
    expect(page).not.toContain('defaultSelection="all"');
    expect(page).toContain("initialGuestIds={selectedTeam?.memberIds ?? initialGuestIds}");
  });
  it("pas de « deadline », « custom » ni « session » dans les textes visibles du formulaire", () => {
    const reminders = readFileSync("src/components/ReminderTimingsField.tsx", "utf8");
    for (const source of [page, reminders]) {
      expect(source).not.toMatch(/Deadline de vote|rappel custom|rappel perso\b/);
    }
    expect(page).toContain("Fin des votes");
    // Audit visuel A13 (30/11) : l'aide du rappel ne montre plus les variables {pote} / {jeu} / {heure},
    // elle donne une phrase d'exemple en français.
    expect(page).not.toContain("{pote}");
    expect(page).toContain("ce soir on joue à Valheim à 21 h");
  });
});
