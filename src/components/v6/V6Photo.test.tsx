// @vitest-environment jsdom
import { createElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { stillAvatarUrl, V6Photo } from "./V6Photo";

afterEach(cleanup);
const gif = "https://cdn.discordapp.com/avatars/123/a_0f9e.gif";
const show = (src: string | null) => render(<V6Photo src={src} size={54} fallback={<i>ZE</i>}>{createElement("img", { src: src ?? undefined, alt: "photo" })}</V6Photo>);

it("avatar Discord animé : l'image reste le GIF, une version fixe sert si les animations sont réduites", () => {
  const { container } = show(gif);
  expect(screen.getByAltText("photo").getAttribute("src")).toBe(gif);
  const source = container.querySelector("source")!;
  expect(source.media).toBe("(prefers-reduced-motion: reduce)");
  expect(decodeURIComponent(source.srcset)).toContain("/123/a_0f9e.png");
});

it("photo déjà fixe ou d'un autre hôte : aucune adresse n'est devinée", () => {
  expect(stillAvatarUrl("https://cdn.discordapp.com/avatars/123/0f9e.png")).toBeNull();
  expect(stillAvatarUrl("https://exemple.test/avatars/123/a_0f9e.gif")).toBeNull();
  expect(show("https://cdn.discordapp.com/avatars/123/0f9e.png").container.querySelector("source")).toBeNull();
});

it("sans photo, ou si elle ne se charge pas : les initiales", () => {
  show(null);
  expect(screen.getByText("ZE")).toBeTruthy();
  cleanup();
  show(gif);
  fireEvent.error(screen.getByAltText("photo"));
  expect(screen.getByText("ZE")).toBeTruthy();
  expect(screen.queryByAltText("photo")).toBeNull();
});
