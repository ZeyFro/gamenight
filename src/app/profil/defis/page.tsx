import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { resolveActiveCommunityId } from "@/lib/community-isolation";
import { getTowerPersonalProgress } from "@/lib/tower-personal-progress";
import { towerRankLabel } from "@/lib/tower-ranks";
import { pageMetadata } from "@/lib/page-title";
import { plural } from "@/lib/plural";
import { Card } from "@/components/ui/Card";
import { TowerRankBadge } from "@/components/TowerRankBadge";

export const dynamic = "force-dynamic";
export const metadata = pageMetadata("Mes défis");

const LINKS = [
  { href: "/tower", label: "The Tower", description: "Tes défis en cours et le tirage du jour." },
  { href: "/tower/palmares", label: "Palmarès Tower", description: "Podium de la saison, classement des familles et récapitulatif de la semaine." },
  { href: "/equipes", label: "Mes familles", description: "Tes familles, leurs candidatures et leurs défis communs." },
];

/** Onglet « Défis » du profil : progression Tower du joueur (lecture seule, déjà calculée pour le palmarès) et accès aux pages de défis. */
export default async function ProfilDefisPage() {
  const user = await getCurrentUser({ recordActivity: false });
  if (!user) redirect("/");
  const communityId = await resolveActiveCommunityId(user.id);
  const progress = communityId ? await getTowerPersonalProgress({ viewerId: user.id, memberId: user.id, communityId }) : null;

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2" aria-labelledby="profil-defis-tower">
        <h2 id="profil-defis-tower" className="text-sm font-semibold text-muted">Ma progression The Tower</h2>
        {progress?.status === "PROGRESS" ? (
          <Card className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <TowerRankBadge rank={progress.rank} />
              <span className="text-sm text-muted">{progress.completedSeasons} {plural(progress.completedSeasons, "saison")} {plural(progress.completedSeasons, "terminée")}</span>
            </div>
            <p className="text-sm text-foreground">
              {progress.floorsClimbed} {plural(Number(progress.floorsClimbed), "étage")} {plural(Number(progress.floorsClimbed), "gagné")} avec les défis · {progress.seasonChallenges} {plural(progress.seasonChallenges, "défi")} {plural(progress.seasonChallenges, "validé")} cette saison
            </p>
            <p className="text-sm text-muted">
              {progress.next
                ? `Prochain rang, ${towerRankLabel(progress.next.rank)} : il reste ${[Number(progress.next.floorsMissing) > 0 ? `${progress.next.floorsMissing} ${plural(Number(progress.next.floorsMissing), "étage")}` : "", progress.next.challengesMissing > 0 ? `${progress.next.challengesMissing} ${plural(progress.next.challengesMissing, "défi")} à valider sur la saison` : ""].filter(Boolean).join(" et ") || "à valider"}.`
                : "Tu as atteint le rang le plus élevé."}
            </p>
          </Card>
        ) : (
          <Card>
            <p className="text-sm text-muted">Les défis The Tower ne sont pas ouverts pour toi pour l’instant (fonction éteinte ou aucune communauté active).</p>
          </Card>
        )}
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="profil-defis-liens">
        <h2 id="profil-defis-liens" className="text-sm font-semibold text-muted">Défis et familles</h2>
        <ul className="grid gap-3 sm:grid-cols-3">
          {LINKS.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className="gn-touch-target relative block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-accent">
                <Card className="card-glow h-full">
                  <p className="font-medium text-foreground">{link.label}</p>
                  <p className="mt-1 text-sm text-muted">{link.description}</p>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
