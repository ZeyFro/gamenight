// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WhatsNewBadge } from "@/components/app/WhatsNewBadge";
import { WHATS_NEW_SEEN_STORAGE_KEY } from "@/lib/home-whats-new-seen";

afterEach(cleanup);
beforeEach(() => { window.localStorage.clear(); });

describe("pastille « nouveau » du menu", () => {
  it("aucune nouveauté : pas de pastille", () => {
    render(<WhatsNewBadge latestAt={null} />);
    expect(screen.queryByLabelText("Nouveau")).toBeNull();
  });

  it("jamais consulté : la pastille apparaît", () => {
    render(<WhatsNewBadge latestAt="2026-12-17T10:00:00.000Z" />);
    expect(screen.getByLabelText("Nouveau")).toBeTruthy();
  });

  it("déjà consulté après la dernière nouveauté : la pastille disparaît", () => {
    window.localStorage.setItem(WHATS_NEW_SEEN_STORAGE_KEY, "2026-12-17T12:00:00.000Z");
    render(<WhatsNewBadge latestAt="2026-12-17T10:00:00.000Z" />);
    expect(screen.queryByLabelText("Nouveau")).toBeNull();
  });

  it("une nouveauté plus récente que la dernière consultation : la pastille revient", () => {
    window.localStorage.setItem(WHATS_NEW_SEEN_STORAGE_KEY, "2026-12-17T10:00:00.000Z");
    render(<WhatsNewBadge latestAt="2026-12-17T12:00:00.000Z" />);
    expect(screen.getByLabelText("Nouveau")).toBeTruthy();
  });
});
