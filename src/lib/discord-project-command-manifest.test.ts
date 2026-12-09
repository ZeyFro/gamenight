import { describe, expect, it } from "vitest";
import commands from "../../scripts/discord-commands.json";

type Option = { type: number; name: string; required?: boolean; options?: Option[]; min_value?: number; max_value?: number };

describe("définition installable de /soiree : choix par autocomplétion", () => {
  type SoireeOption = Option & { autocomplete?: boolean };
  const command = commands.find((candidate) => candidate.name === "soiree") as { options: SoireeOption[] };

  it("les sous-commandes de soirée proposent les options éligibles en autocomplétion", () => {
    for (const name of ["voir", "rejoindre", "quitter", "postuler", "retirer-candidature", "admettre", "refuser-candidature"]) {
      const option = command.options.find((sub) => sub.name === name)?.options?.[0] as SoireeOption;
      expect(option).toMatchObject({ type: 3, name: "soiree", required: true, autocomplete: true });
      // Discord interdit `choices` avec `autocomplete` : la valeur tapée à la main (référence ancienne) reste valable.
      expect(option).not.toHaveProperty("choices");
    }
    for (const name of ["admettre", "refuser-candidature"]) {
      expect(command.options.find((sub) => sub.name === name)?.options?.[1]).toMatchObject({ type: 6, name: "membre", required: true });
    }
  });
});

describe("définition installable de /projet", () => {
  const command = commands.find((candidate) => candidate.name === "projet") as { options: Option[] } | undefined;

  it("expose exactement les sous-commandes du handler, en serveur et pour tous les membres", () => {
    expect(command).toMatchObject({ name: "projet", type: 1, default_member_permissions: null, integration_types: [0], contexts: [0] });
    expect(command?.options.map((option) => option.name)).toEqual(["liste", "voir", "rejoindre", "quitter", "creer", "recrutement", "espace"]);
    expect(command?.options.every((option) => option.type === 1)).toBe(true);
  });

  it("ne crée plus d'équipe : `creer` n'a plus aucune option et renvoie vers /equipe creer ; noms d'options sans accent", () => {
    const create = command?.options.find((option) => option.name === "creer");
    expect(create?.options).toBeUndefined();
    expect(create && "description" in create ? String((create as { description: string }).description) : "").toContain("/equipe creer");
    for (const sub of command?.options ?? []) for (const option of sub.options ?? []) expect(option.name).toMatch(/^[a-z_]{1,32}$/);
  });

  it("garde les trois premières sous-commandes de /equipe et l'option equipe_id, puis ajoute la gestion (creer, inviter, quitter, dissoudre, titre, infos)", () => {
    const team = commands.find((candidate) => candidate.name === "equipe") as { options: Option[] };
    expect(team.options.map((option) => option.name)).toEqual(["liste", "moi", "rejoindre", "creer", "inviter", "quitter", "dissoudre", "titre", "infos"]);
    expect(team.options[2].options?.[0]).toMatchObject({ name: "equipe_id", required: true });
  });
});
