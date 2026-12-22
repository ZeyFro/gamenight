import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { USER_RELATION_PLAN } from "@/lib/account-deletion-plan";

/**
 * Règle du propriétaire (missions `WISHLIST_VOTED` et `WISHLIST_PROPOSED`) : supprimer puis reproposer un jeu, ou retirer puis
 * refaire un vote, ne compte pas. Elle tient PAR CONSTRUCTION : seule une ligne CRÉÉE compte, et aucun code de `src/` ne
 * supprime une entrée de wishlist, un vote ou un parent qui les supprimerait en cascade (jeu, communauté, compte). Seule
 * exception : la suppression de compte efface les votes ET les missions de la personne, qui repart d'un compte neuf.
 */
const RULE =
  "Une suppression d'entrée ou de vote de wishlist apparaît dans src/. Règle des missions : supprimer puis reproposer un jeu (ou revoter) " +
  "ne doit PAS compter. Avant d'accepter ce code, faire retenir au moteur ce qui a déjà été compté (voir docs/MISSIONS_MOTEUR.md, « Wishlist »), " +
  "puis adapter ce test.";

const DELETIONS: readonly RegExp[] = [
  // Client Prisma : l'entrée, le vote, ou un parent en cascade.
  /\.\s*(?:gameWishlist|gameWishlistVote|game|community|user)\s*\.\s*(?:delete|deleteMany)\s*\(/,
  // Écritures imbriquées depuis un parent.
  /\b(?:wishlistEntries|wishlistGames|wishlistVotes|wishlistProposals|wishlistPurchases|votes)\s*:\s*\{\s*(?:delete|deleteMany|set)\s*:/,
  // SQL brut.
  /(?:DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\s+(?:"?public"?\.)?"?(?:GameWishlist|GameWishlistVote|Game|Community|User)\b/i,
];
const deletes = (source: string) => DELETIONS.some((pattern) => pattern.test(source));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("missions wishlist : aucune suppression dans src/", () => {
  it("le détecteur reconnaît les formes de suppression, sans confondre les voisins", () => {
    for (const bad of [
      "await scopedDb.gameWishlist.delete({ where: { id } })", "tx.gameWishlistVote\n  .deleteMany({})", "prisma.game.deleteMany({})",
      "prisma.community.delete({ where })", "tx.user.delete({ where })", "data: { votes: { deleteMany: {} } }", "data: { wishlistEntries: { set: [] } }",
      'tx.$executeRaw`DELETE FROM "GameWishlistVote" WHERE 1=1`', 'TRUNCATE "GameWishlist" CASCADE',
    ]) expect(deletes(bad), bad).toBe(true);
    for (const fine of [
      "prisma.userGame.deleteMany({})", "scopedDb.discordActivityGameVote.deleteMany({})", "prisma.vote.delete({})", "tx.gameWishlist.updateMany({})",
      'DELETE FROM "GameWishlistArchive"', "votes: { select: { userId: true } }",
    ]) expect(deletes(fine), fine).toBe(false);
  });

  it("aucun fichier de src/ ne supprime une entrée, un vote ou un parent en cascade", () => {
    expect(sourceFiles("src").filter((file) => deletes(readFileSync(file, "utf8"))), RULE).toEqual([]);
  });

  it("suppression de compte (suppressions génériques) : entrées conservées ; votes effacés seulement avec les missions", () => {
    expect(USER_RELATION_PLAN["GameWishlist.proposedById"].action, RULE).toBe("KEEP");
    expect(USER_RELATION_PLAN["GameWishlist.purchasedById"].action, RULE).toBe("KEEP");
    expect(USER_RELATION_PLAN["Game.addedById"].action, RULE).toBe("KEEP");
    expect(USER_RELATION_PLAN["GameWishlistVote.userId"].action).toBe("DELETE");
    expect(USER_RELATION_PLAN["MissionAssignment.userId"].action, RULE).toBe("DELETE");
  });
});
