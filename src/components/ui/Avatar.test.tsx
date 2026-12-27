import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Avatar } from "./Avatar";

describe("Avatar sans photo", () => {
  it("reste un contenu de phrase, valide dans un <p> (#1239)", () => {
    const html = renderToStaticMarkup(<Avatar src={null} alt="melah" />);
    expect(html).toMatch(/^<span /);
    expect(html).not.toContain("<div");
  });
});
