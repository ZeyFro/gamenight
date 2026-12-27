import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { pageMetadata } from "@/lib/page-title";

export const metadata = pageMetadata("Bien démarrer");

interface Step {
  title: string;
  icon: string;
  text: string;
  href: string;
  label: string;
}

const STEPS: readonly Step[] = [
  {
    title: "Compléter ton profil",
    icon: "🙂",
    text: "Personnalise ton profil : pseudo, présentation, style. Les autres membres te reconnaissent plus vite.",
    href: "/profil",
    label: "Aller à mon profil",
  },
  {
    title: "Remplir ta bibliothèque",
    icon: "🎮",
    text: "Ajoute les jeux auxquels tu joues déjà. Le groupe voit alors ce que tu peux proposer ou rejoindre.",
    href: "/bibliotheque",
    label: "Ajouter mes jeux",
  },
  {
    title: "Rejoindre une soirée",
    icon: "🗓️",
    text: "Parcours les soirées à venir et rejoins-en une : c'est la manière la plus simple de jouer avec le groupe.",
    href: "/sessions",
    label: "Voir les soirées",
  },
  {
    title: "Créer une soirée",
    icon: "✨",
    text: "Propose ta propre soirée : choisis un jeu, une date, et invite le groupe à te rejoindre.",
    // Ancre du formulaire de création de /sessions (SessionCreateFields, id="nouvelle-soiree") : le lien
    // arrive sur le formulaire, plus sur la liste visée par « Voir les soirées ».
    href: "/sessions#nouvelle-soiree",
    label: "Créer une soirée",
  },
];

/** Étapes des fonctions récentes : listées seulement quand leur interrupteur est allumé. */
function extraSteps(env: Record<string, string | undefined> = process.env): Step[] {
  const on = (name: string) => env[name] === "true";
  return [
    on("TCG_ENABLED") && { title: "Ouvrir tes boosters", icon: "🃏", text: "Des cartes à collectionner t’attendent. Ouvre un booster et commence ton album.", href: "/cartes", label: "Voir mes cartes" },
    on("MISSIONS_ENABLED") && { title: "Suivre tes missions", icon: "🎯", text: "De petits objectifs chaque jour et chaque semaine. Rien à perdre si tu en manques une.", href: "/missions", label: "Voir mes missions" },
    on("ASSISTANT_ENABLED") && { title: "Demander à l’assistant", icon: "✨", text: "Tu ne sais pas par où commencer ? Écris ce que tu veux faire, il te guide.", href: "/assistant", label: "Ouvrir l’assistant" },
  ].filter((step): step is Step => step !== false);
}

const DISCORD_COMMANDS: readonly { command: string; text: string }[] = [
  { command: "/aide", text: "la liste complète des commandes disponibles sur le serveur." },
  { command: "/profil", text: "ton étage, ton niveau, tes badges et tes familles." },
  { command: "/soiree", text: "voir, rejoindre ou créer une soirée sans quitter Discord." },
];

export default function BienDemarrerPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <header>
        <p className="gn-eyebrow text-sm font-medium text-accent">Nouveau sur GameNight ?</p>
        <h1 className="mt-1 text-2xl font-semibold text-foreground sm:text-3xl">Bien démarrer</h1>
        <p className="mt-2 text-sm text-muted">
          Quelques étapes pour prendre tes marques et jouer avec le groupe.
        </p>
      </header>

      <ol className="flex flex-col gap-4">
        {[...STEPS, ...extraSteps()].map((step, index) => (
          <li key={step.title}>
            <Card className="flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <span className="text-2xl" aria-hidden>
                  {step.icon}
                </span>
                <div>
                  <p className="text-xs font-medium text-muted">Étape {index + 1}</p>
                  <h2 className="font-semibold text-foreground">{step.title}</h2>
                  <p className="mt-1 text-sm text-muted">{step.text}</p>
                </div>
              </div>
              <Link
                href={step.href}
                className="gn-button gn-button-primary self-start rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
              >
                {step.label}
              </Link>
            </Card>
          </li>
        ))}
      </ol>

      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold text-foreground">Commandes Discord utiles</h2>
        <p className="text-sm text-muted">
          GameNight se pilote aussi depuis Discord, sans ouvrir le site.
        </p>
        <ul className="flex flex-col gap-2 text-sm">
          {DISCORD_COMMANDS.map((item) => (
            <li key={item.command}>
              <code className="rounded bg-surface-hover px-1.5 py-0.5 text-foreground">{item.command}</code>{" "}
              <span className="text-muted">— {item.text}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
