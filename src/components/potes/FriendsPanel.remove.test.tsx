import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// #1194 : un ami accepté doit pouvoir être retiré depuis « Potes ».
vi.mock("@/app/potes/friends-actions", () => ({ cancelFriendRequestAction: vi.fn(), removeFriendAction: vi.fn(), respondFriendRequestAction: vi.fn(), sendFriendRequestAction: vi.fn() }));
vi.mock("@/app/potes/favorites-actions", () => ({ addPoteFavoriteAction: vi.fn() }));
import { FriendsPanel } from "./FriendsPanel";
import type { DirectoryPage } from "@/lib/pote-directory";

const render = (relation: string) => renderToStaticMarkup(<FriendsPanel incoming={[]} outgoing={[]} directory={{
  query: "", page: 1, pageCount: 1, total: 1,
  hits: [{ id: "ami1", discordId: "123", name: "Melah", avatar: null, relation, favorite: false }],
} as DirectoryPage} />);

describe("Potes : retirer un ami", () => {
  it("ami : « Déjà ami » et retrait en deux temps, plus de bouton « Ajouter » grisé", () => {
    const html = render("friend");
    expect(html).toContain("Déjà ami");
    expect(html).toContain('aria-label="Retirer Melah des amis"');
    expect(html).toContain('name="friendId" value="ami1"');
    expect(html).not.toContain(">Ajouter<");
  });

  it.each(["none", "pending_sent", "pending_received"])("relation « %s » : aucun retrait proposé", (relation) => {
    expect(render(relation)).not.toContain("Retirer");
  });
});
