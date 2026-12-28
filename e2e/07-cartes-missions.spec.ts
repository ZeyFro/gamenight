import { randomInt } from "node:crypto";
import { CARD_GAME, CARDS } from "./support/cartes-catalogue.mjs";
import { START_FRAGMENTS, START_XP, buyBooster, expect, test, whenInteractive } from "./support/cartes";

/**
 * Parcours complet : gagner un booster, l'ouvrir, voir l'album, recycler, fabriquer, finir les trois missions du jour, ouvrir le coffre.
 *
 * Tout passe par l'écran et les vraies actions serveur. Ne sont semés que le catalogue, l'XP et les fragments de départ
 * (`support/cartes.ts`), choisis pour que ni le tirage du booster ni celui des missions ne change le résultat.
 * Chaque étape est vérifiée à l'écran, en base, puis après un rechargement.
 */
test("du premier booster au coffre du jour", async ({ page, cardsMember }) => {
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") pageErrors.push(message.text()); });

  const dailyMission = page.getByRole("listitem").filter({ hasText: "Ouvrir 1 booster" });
  const dailyChest = page.getByRole("group", { name: "Coffre du jour" });
  const vault = page.getByRole("region", { name: "Booster de la Tour" });
  const openButton = vault.getByRole("button", { name: "Ouvrir un booster" });

  await test.step("départ : rien n'est fait", async () => {
    await page.goto("/missions");
    await expect(dailyMission).toContainText("0 / 1");
    await expect(dailyChest).toContainText("Verrouillé");
    await expect(dailyChest.getByRole("button")).toHaveCount(0);
    expect(await cardsMember.state()).toEqual({
      boosters: 0, xpBalance: START_XP, fragments: START_FRAGMENTS, cards: {}, openings: 0,
      dailyMissions: ["AVAILABILITY_SET 0/1 ACTIVE", "BOOSTER_OPENED 0/1 ACTIVE", "WISHLIST_PROPOSED 0/1 ACTIVE"], chests: [],
    });
  });

  await test.step("gagner deux boosters avec son XP", async () => {
    await page.goto("/cartes");
    await expect(vault).toContainText("Aucun booster");
    await expect(openButton).toBeDisabled();
    await buyBooster(page, 350);
    await expect(vault).toContainText("1 booster à ouvrir");
    await buyBooster(page, 200);
    await expect(vault).toContainText("2 boosters à ouvrir");
    await page.reload();
    await expect(vault).toContainText("2 boosters à ouvrir");
    expect(await cardsMember.state()).toMatchObject({ boosters: 2, xpBalance: 200, openings: 0 });
  });

  await test.step("ouvrir : un double clic ne débite qu'un booster", async () => {
    let actions = 0;
    page.on("request", (request) => { if (request.method() === "POST" && request.headers()["next-action"]) actions += 1; });
    await (await whenInteractive(openButton)).dblclick();
    const opening = page.getByRole("dialog", { name: "Ouverture du booster" });
    await opening.getByRole("button", { name: "Passer" }).click();
    await expect(opening).toHaveAttribute("data-phase", "ready");
    const cards = opening.getByRole("button", { name: new RegExp(`^Carte \\d sur 5 : ${CARDS.drawn.name}, Commune`) });
    await expect(cards).toHaveCount(5);
    await expect(opening.getByRole("button", { name: /, nouvelle$/ })).toHaveCount(1);
    await expect(opening.getByRole("button", { name: "Ouvrir un autre (1)" })).toBeVisible();
    await opening.getByRole("button", { name: "Terminer" }).click();
    await expect(opening).toHaveCount(0);
    await expect(vault).toContainText("1 booster à ouvrir");
    await page.reload();
    await expect(vault).toContainText("1 booster à ouvrir");
    expect(actions).toBe(1);
    expect(await cardsMember.state()).toMatchObject({ boosters: 1, openings: 1, cards: { [CARDS.drawn.name]: 5 } });
  });

  await test.step("voir l'album, sans rien apprendre de la carte manquante", async () => {
    await page.getByRole("navigation", { name: "Pages des cartes" }).getByRole("link", { name: "Album" }).click();
    const game = page.getByRole("link", { name: new RegExp(CARD_GAME.name) });
    await expect(game).toContainText("1 sur 2 · 50 %");
    await expect(game).toContainText("1 manquante, dont 1 exclusive");
    await game.click();
    await expect(page.getByRole("heading", { level: 1, name: CARD_GAME.name })).toBeVisible();
    await (await whenInteractive(page.getByRole("button", { name: new RegExp(CARDS.drawn.name) }))).click();
    const detail = page.getByRole("dialog", { name: CARDS.drawn.name });
    await expect(detail).toContainText("5 exemplaires");
    await detail.getByRole("button", { name: "Fermer" }).click();
    await page.reload();
    await expect(page.getByRole("button", { name: new RegExp(CARDS.drawn.name) })).toContainText("5 exemplaires");
    expect(await page.content()).not.toContain(CARDS.exclusive.name);
  });

  const craftButton = page.getByRole("button", { name: "Fabriquer une carte Commune" });

  await test.step("recycler les quatre doublons", async () => {
    await cardsMember.activateUpcomingCard();
    await page.goto("/cartes/atelier");
    await expect(craftButton).toBeDisabled();
    await expect(page.getByText("Il te manque 4 fragments.")).toBeVisible();
    const recycling = page.getByRole("region", { name: "Recycler tes doublons" });
    await (await whenInteractive(recycling.getByRole("button", { name: new RegExp(CARDS.drawn.name) }))).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Tous (4)" }).click();
    await dialog.getByRole("button", { name: "Recycler 4 doublons" }).click();
    await expect(dialog).toContainText("Tu as maintenant 10 fragments de rareté Commune. Il te reste 1 exemplaire de cette carte.");
    await dialog.getByRole("button", { name: "Terminé" }).click();
    await expect(recycling).toContainText("Aucun doublon à recycler");
    await page.reload();
    await expect(recycling).toContainText("Aucun doublon à recycler");
    expect(await cardsMember.state()).toMatchObject({ fragments: 10, cards: { [CARDS.drawn.name]: 1 } });
  });

  await test.step("fabriquer la carte qui manque", async () => {
    await (await whenInteractive(craftButton)).click();
    const dialog = page.getByRole("dialog");
    expect(await page.content()).not.toContain(CARDS.upcoming.name);
    await dialog.getByRole("button", { name: "Fabriquer pour 10" }).click();
    await expect(dialog.getByRole("status")).toHaveText(`Tu obtiens ${CARDS.upcoming.name}, Commune.`);
    await expect(dialog).toContainText("Il te reste 0 fragment de rareté Commune.");
    await dialog.getByRole("link", { name: "Voir dans l'album" }).click();
    await expect(page.getByRole("button", { name: new RegExp(CARDS.upcoming.name) })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("region", { name: "Ta progression" })).toContainText("2 sur 3");
    expect(await cardsMember.state()).toMatchObject({ fragments: 0, cards: { [CARDS.drawn.name]: 1, [CARDS.upcoming.name]: 1 } });
  });

  await test.step("la mission du booster est finie, le coffre attend les deux autres", async () => {
    await page.goto("/missions");
    await expect(dailyMission).toContainText("Terminée");
    await expect(dailyChest).toContainText("Verrouillé");
    await expect(dailyChest.getByRole("button")).toHaveCount(0);
  });

  await test.step("indiquer une disponibilité", async () => {
    await page.goto("/disponibilites");
    await (await whenInteractive(page.getByRole("button", { name: "+ Dispo en soirée (20h–00h) en un clic" }).first())).click();
    await expect(page.getByText("Dispo sauvegardée")).toBeVisible();
  });

  await test.step("proposer un jeu à la wishlist", async () => {
    // Seule la recherche de jeux (service externe) est simulée ; la proposition passe par la vraie action serveur.
    const game = { igdbId: randomInt(1_000_000, 2_000_000_000), name: "Jeu Proposé de Recette", coverUrl: null };
    await page.route("**/api/igdb/search?*", (route) => route.fulfill({ json: { results: [game] } }));
    await page.goto("/wishlist");
    const search = page.getByPlaceholder("Rechercher un jeu dans la base de jeux…");
    await (await whenInteractive(search)).fill("Recette");
    await page.getByRole("button", { name: game.name }).click();
    await page.getByRole("button", { name: "Proposer", exact: true }).click();
    await expect(page.getByText(game.name).first()).toBeVisible();
    await expect.poll(async () => (await cardsMember.state()).dailyMissions).toContain("WISHLIST_PROPOSED 1/1 COMPLETED");
  });

  await test.step("les trois missions du jour sont finies", async () => {
    await page.goto("/missions");
    await expect(dailyChest).toContainText("Prêt");
    expect(await cardsMember.state()).toMatchObject({
      boosters: 1, chests: [],
      dailyMissions: ["AVAILABILITY_SET 1/1 COMPLETED", "BOOSTER_OPENED 1/1 COMPLETED", "WISHLIST_PROPOSED 1/1 COMPLETED"],
    });
  });

  await test.step("ouvrir le coffre du jour donne un booster", async () => {
    await (await whenInteractive(dailyChest.getByRole("button", { name: "Ouvrir le coffre" }))).click();
    await expect(dailyChest.getByRole("status")).toContainText("+1 booster Tu en as 2 en réserve.");
    await page.reload();
    await expect(dailyChest).toContainText("Déjà ouvert. Le prochain arrive demain.");
    await expect(dailyChest.getByRole("button")).toHaveCount(0);
    await dailyChest.getByRole("link", { name: "Ouvrir mes boosters" }).click();
    await expect(vault).toContainText("2 boosters à ouvrir");
    expect(await cardsMember.state()).toMatchObject({ boosters: 2, xpBalance: 200, openings: 1, chests: ["daily"] });
  });

  expect(pageErrors).toEqual([]);
});

test("mouvement réduit : les cartes s'affichent sans animation", async ({ page, cardsMember }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/cartes");
  await buyBooster(page, 350);
  await page.getByRole("button", { name: "Ouvrir un booster" }).click();
  const opening = page.getByRole("dialog", { name: "Ouverture du booster" });
  // `data-instant` sans avoir cliqué sur « Passer » : l'animation n'a pas été jouée.
  await expect(opening).toHaveAttribute("data-instant", "true");
  await expect(opening).toHaveAttribute("data-phase", "ready");
  await expect(opening.getByRole("button", { name: /^Carte \d sur 5/ })).toHaveCount(5);
  await opening.getByRole("button", { name: "Terminer" }).click();
  await expect(page.getByText("Aucun booster", { exact: true })).toBeVisible();
  expect(await cardsMember.state()).toMatchObject({ boosters: 0, openings: 1 });
});
