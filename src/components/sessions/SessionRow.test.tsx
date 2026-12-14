// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SessionRow, type SessionRowData } from "./SessionRow";

vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));

it("compte les inscriptions confirmées, pas les votes", () => {
  const session = {
    id: "session-1",
    date: new Date("2026-12-15T20:00:00Z"),
    name: "Soirée test",
    status: "SCHEDULED",
    decidedGameId: "game-1",
    decidedGame: { name: "Among Us" },
    communityTeam: null,
    _count: { proposals: 1 },
    proposals: [{ gameId: "game-1", votes: [
      { userId: "host", user: { discordName: "Hôte", discordAvatar: null, color: "#111111" } },
      { userId: "melah", user: { discordName: "Melah", discordAvatar: null, color: "#222222" } },
    ] }],
    seats: [{ userId: "melah", user: { discordName: "Melah", discordAvatar: null, color: "#222222" } }],
  } as unknown as SessionRowData;

  render(<SessionRow session={session} needsSuperlativeVote={false} />);

  expect(screen.getByText("1 joueur inscrit")).toBeTruthy();
  expect(screen.queryByText("2 joueurs inscrits")).toBeNull();
});
