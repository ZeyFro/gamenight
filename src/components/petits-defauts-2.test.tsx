// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/mini-jeux/actions", () => ({ answerQuizAction: vi.fn() }));
vi.mock("@/components/cartes/use-card-action", () => ({ useCardAction: () => ({ busy: false, error: null, run: async () => true }) }));
import { QuizPlay } from "./mini-jeux/QuizPlay";
import { LEGACY_REDIRECTS } from "@/lib/legacy-redirects";
import { publicPlayerName } from "@/lib/public-name";
import { equivalentGameIds, uniqueGameOptions } from "@/lib/game-search";

afterEach(cleanup);

describe("petits défauts vus en production (28/12)", () => {
  it("quiz : la correction affichée sous la question suivante dit que c'est la précédente", async () => {
    const props = { day: "2026-12-28", total: 3, score: 0 };
    const { rerender } = render(<QuizPlay {...props} answeredCount={0} last={null} current={{ position: 0, text: "Q1 ?", options: ["a", "b"] }} />);
    fireEvent.click(screen.getByRole("button", { name: "a" }));
    rerender(<QuizPlay {...props} answeredCount={1} last={{ question: "Q1 ?", correction: "Bonne réponse : a" }} current={{ position: 1, text: "Q2 ?", options: ["c", "d"] }} />);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Question précédente : Q1 ?Bonne réponse : a"));
  });

  it("un pseudo bloqué n'est pas confondu avec un profil masqué", () => {
    expect(publicPlayerName("Salope")).toBe("Pseudo masqué");
  });

  it("« Battlefield 6 » et « Battlefield™ 6 » : un seul choix, qui couvre les deux fiches", () => {
    const games = [{ id: "igdb", name: "Battlefield 6", igdbId: 1 }, { id: "steam", name: "Battlefield™ 6", steamAppId: 2 }];
    expect(uniqueGameOptions(games)).toHaveLength(1);
    expect(equivalentGameIds(games, "igdb")).toEqual(["igdb", "steam"]);
  });

  it("/jeux mène à la bibliothèque", () => {
    expect(LEGACY_REDIRECTS).toContainEqual({ source: "/jeux", destination: "/bibliotheque" });
  });

  it("boîte à idées : les deux champs disent qu'ils sont obligatoires", () => {
    const source = readFileSync("src/components/v6/V6Ideas.tsx", "utf8");
    expect(source.match(/\(obligatoire\)/g)).toHaveLength(2);
  });
});
