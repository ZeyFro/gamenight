import { describe, expect, it } from "vitest";
import commands from "../../scripts/discord-commands.json";

type Option = { type: number; name: string; required?: boolean; autocomplete?: boolean; options?: Option[]; choices?: Array<{ name: string; value: string }> };

describe("définition installable de /soiree : choix par autocomplétion", () => {
  type SoireeOption = Option & { autocomplete?: boolean };
  const command = commands.find((candidate) => candidate.name === "soiree") as { options: SoireeOption[] };

  it("les sous-commandes de soirée proposent les options éligibles en autocomplétion", () => {
    for (const name of ["voir", "rejoindre", "quitter", "postuler", "retirer-candidature", "admettre", "refuser-candidature"]) {
      const option = command.options.find((sub) => sub.name === name)?.options?.[0] as SoireeOption;
      expect(option).toMatchObject({ type: 3, name: "soiree", required: true, autocomplete: true });
      expect(option).not.toHaveProperty("choices");
    }
    for (const name of ["admettre", "refuser-candidature"]) {
      expect(command.options.find((sub) => sub.name === name)?.options?.[1]).toMatchObject({ type: 6, name: "membre", required: true });
    }
  });
});

describe("définition installable de /projet", () => {
  const command = commands.find((candidate) => candidate.name === "projet") as { options: Option[] };
  it("expose les actions sur les projets Project et les options éligibles en autocomplétion", () => {
    expect(command).toMatchObject({ name: "projet", type: 1, default_member_permissions: null, integration_types: [0], contexts: [0] });
    expect(command.options.map((option) => option.name)).toEqual(["liste", "voir", "rejoindre", "quitter", "creer", "valider"]);
    for (const subcommand of ["voir", "rejoindre", "quitter", "valider"]) {
      expect(command.options.find((option) => option.name === subcommand)?.options?.[0]).toMatchObject({ name: "projet", autocomplete: true });
    }
    expect(command.options.find((option) => option.name === "creer")?.options?.map((option) => option.name)).toEqual(["nom", "description", "fin", "jeu", "heure", "places"]);
  });

  it("garde la commande /equipe distincte et propose le mode dès la création", () => {
    const team = commands.find((candidate) => candidate.name === "equipe") as { options: Option[] };
    expect(team.options.map((option) => option.name)).toEqual(["liste", "moi", "rejoindre", "creer", "inviter", "quitter", "dissoudre", "titre", "infos"]);
    expect(team.options.find((option) => option.name === "creer")?.options?.map((option) => option.name)).toEqual(["nom", "mode"]);
    expect(team.options.find((option) => option.name === "creer")?.options?.[1]?.choices?.map((choice) => choice.value)).toEqual(["OPEN", "APPLICATION", "INVITE_ONLY"]);
  });
});
