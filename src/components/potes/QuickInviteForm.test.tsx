// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
vi.mock("@/app/potes/invite-actions", () => ({ quickInvitePoteAction: vi.fn() }));
import { NewSessionLink } from "./QuickInviteForm";

afterEach(cleanup);

it("redirige vers le formulaire réel et conserve le pote à préremplir", () => {
  render(<NewSessionLink guestId="member-a" />);

  expect(screen.getByRole("link", { name: /Créer une soirée/ }).getAttribute("href"))
    .toBe("/sessions?notifyUserId=member-a#nouvelle-soiree");
});
