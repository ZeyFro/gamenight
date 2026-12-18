// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ polls: [] as Array<{ id: string; title: string; status: string; sessionId: string | null; createdAt: Date }> }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => ({ id: "user-1" }) }));
vi.mock("@/lib/session-availability-poll-data", () => ({ listAvailabilityPolls: async () => mocks.polls }));

import AvailabilityPollsPage from "./page";

afterEach(() => { cleanup(); mocks.polls = []; });

describe("liste des sondages de disponibilités : jeu à voter + phrase de sondage de date", () => {
  it("affiche « jeu à voter » et la phrase explicative sur chaque carte", async () => {
    mocks.polls = [{ id: "poll-1", title: "Choisissons vendredi", status: "OPEN", sessionId: null, createdAt: new Date() }];
    const { container } = render(await AvailabilityPollsPage());
    expect(container.textContent).toContain("Jeu à voter");
    expect(container.textContent).toContain("Sondage de date : les participants indiquent leurs disponibilités, pas leur jeu préféré.");
  });

  it("affiche « Clos » pour un sondage fermé automatiquement (pas de sessionId)", async () => {
    mocks.polls = [{ id: "poll-2", title: "Samedi ?", status: "CLOSED", sessionId: null, createdAt: new Date() }];
    const { container } = render(await AvailabilityPollsPage());
    expect(container.textContent).toContain("Clos");
  });
});
