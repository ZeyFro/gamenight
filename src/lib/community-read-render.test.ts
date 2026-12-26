// Pendant le rendu d'une page, la même lecture n'est faite qu'une fois ; hors rendu, chaque appel relit.
import { describe, expect, it, vi } from "vitest";

const render = vi.hoisted(() => ({ active: false, store: new Map<unknown, unknown>() }));
// `cache` de React ne retient que pendant un rendu serveur : on le reproduit.
vi.mock("react", () => ({
  cache: <T,>(create: () => T) => () => {
    if (!render.active) return create();
    if (!render.store.has(create)) render.store.set(create, create());
    return render.store.get(create) as T;
  },
}));

import { communityRead } from "./community-read-context";

describe("lectures communautaires", () => {
  it("pendant un rendu : une seule lecture par clé", async () => {
    render.active = true;
    const read = vi.fn(async () => 1);
    await Promise.all([communityRead("a", read), communityRead("a", read), communityRead("b", read)]);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("hors rendu (action, cron) : rien n'est gardé", async () => {
    render.active = false;
    const read = vi.fn(async () => 1);
    await communityRead("a", read);
    await communityRead("a", read);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
