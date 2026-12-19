// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const nav = vi.hoisted(() => ({ path: "/profil/defis" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));
import { ProfilTabs } from "./ProfilTabs";
afterEach(cleanup);
it("rend le palmarès Tower accessible depuis l'onglet Défis du profil", () => {
  nav.path = "/profil/defis";
  render(<ProfilTabs />);
  expect(screen.getByRole("link", { name: "Palmarès Tower" }).getAttribute("href")).toBe("/tower/palmares");
});
