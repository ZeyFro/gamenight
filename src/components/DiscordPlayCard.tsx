import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import type { VoiceEveningSouvenir } from "@/lib/discord-play";

const day = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long" });
const time = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });

/** R12 : accord séparé « jeu affiché sur Discord » et derniers souvenirs de soirées vocales de la personne connectée. */
export function DiscordPlayCard({ consented, open, voice, evenings, action }: {
  consented: boolean; open: boolean; voice: boolean; evenings: VoiceEveningSouvenir[]; action: () => Promise<void>;
}) {
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold text-foreground">Jeu affiché sur Discord</h2>
      <p className="text-sm text-muted">
        Si tu l’actives, GameNight lit toute la journée le jeu que Discord affiche, sur les serveurs GameNight dont tu es membre,
        pour te donner de l’XP (même barème et même maximum de 6 h par jour que Steam, jamais deux fois la même heure).
        {voice && " Quand vous êtes au moins deux dans le même salon vocal sur le même jeu pendant 15 minutes, la partie compte pour votre affinité et la mission « avec des potes »."}
      </p>
      <p className="text-sm text-muted">
        Gardé : le jeu, l’heure de début et de fin (30 jours ; les soirées vocales 1 an). Jamais le son, jamais ton statut
        personnalisé, ni ta musique, ni ton statut en ligne. Désactivé par défaut et séparé du partage Steam. Si tu l’arrêtes,
        ces données sont effacées ; l’XP déjà gagnée reste.
      </p>
      <p className="text-xs text-faint">
        Rien n’est vu si tu es invisible ou hors ligne, si le partage d’activité est coupé dans Discord, ou si Discord ne détecte
        pas le jeu (c’est souvent le cas sur Switch et sur téléphone).
      </p>
      {!open && <p className="text-xs text-faint">Cette fonction est fermée pour l’instant : tu peux seulement retirer ton accord.</p>}
      <form action={action}>
        <Button type="submit" variant="secondary" fullWidthOnMobile>
          {consented ? "Ne plus lire mon jeu sur Discord" : "Lire mon jeu affiché sur Discord"}
        </Button>
      </form>
      {evenings.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <h3 className="text-sm font-semibold text-foreground">Tes dernières soirées vocales</h3>
          <ul className="flex flex-col gap-2 text-sm text-muted">
            {evenings.map(evening => (
              <li key={evening.eveningId}>
                <span className="text-foreground">{day.format(evening.startedAt)}</span>
                <ul>
                  {evening.games.map((game, i) => (
                    <li key={i}>{game.gameName ?? "En vocal ensemble"} : {time.format(game.startedAt)} à {time.format(game.endedAt)}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
