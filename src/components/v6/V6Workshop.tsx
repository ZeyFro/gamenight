"use client";

import { useSearchParams } from "next/navigation";
import { CraftSection } from "@/components/cartes/CraftSection";
import { ProfileCardsEditor } from "@/components/cartes/ProfileCardsEditor";
import { RecycleSection } from "@/components/cartes/RecycleSection";
import { XpBoostPanel } from "@/components/cartes/XpBoostPanel";
import { rarityLabel, rarityStyle } from "@/lib/tcg/rarity-display";
import { V6CraftGauge } from "./V6CardExtras";
import type { ProfileCardsScreen, WorkshopScreen, XpBoostScreen } from "@/lib/tcg/screen-reads";

type Tool = "fabriquer" | "recycler" | "boost" | "vitrine";
const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: "fabriquer", label: "Fabriquer", hint: "Fragments → carte" },
  { id: "recycler", label: "Recycler", hint: "Doublon → fragments" },
  { id: "boost", label: "Boost d’XP", hint: "Doublon → XP" },
  { id: "vitrine", label: "Ma vitrine", hint: "Sur mon profil" },
];

/**
 * Les quatre outils existent déjà : la V6 n'en montre qu'UN à la fois, avec les fragments toujours visibles.
 * `boost` et `profile` valent `null` quand `TCG_USAGES_ENABLED` est éteint : leurs outils n'apparaissent pas.
 */
export function V6Workshop({ screen, boost, profile, member, renderedAt, gauge = false }: {
  screen: WorkshopScreen; boost: XpBoostScreen | null; profile: ProfileCardsScreen | null; member: { name: string; discordAvatar: string | null }; renderedAt: Date; gauge?: boolean;
}) {
  const tools = TOOLS.filter(({ id }) => (id !== "boost" || boost) && (id !== "vitrine" || profile));
  // L'adresse retient l'outil (`?outil=`) : un lien l'ouvre, « Précédent » y revient. Inconnu ou éteint : « Fabriquer ».
  const asked = useSearchParams().get("outil");
  const tool: Tool = tools.find(({ id }) => id === asked)?.id ?? "fabriquer";
  // Remplace l'adresse sans relire la page : « Précédent » quitte l'atelier, comme avant.
  const setTool = (id: Tool) => window.history.replaceState(null, "", id === "fabriquer" ? "/cartes/atelier" : `/cartes/atelier?outil=${id}`);
  return (
    <div className="v6-workshop">
      {gauge ? <V6CraftGauge screen={screen} /> : <dl className="v6-fragments" aria-label="Tes fragments">
        {screen.scales.map(({ rarity, fragments }) => <div key={rarity} style={rarityStyle(rarity)}><dt><i aria-hidden="true" />{rarityLabel(rarity)}</dt><dd>{fragments.toLocaleString("fr-FR")}</dd></div>)}
      </dl>}
      <div className="v6-tools" role="group" aria-label="Outil de l’atelier">
        {tools.map((t) => <button key={t.id} type="button" aria-pressed={t.id === tool} onClick={() => setTool(t.id)}><b>{t.label}</b><small>{t.hint}</small></button>)}
      </div>
      <div className="gn-card v6-card v6-tool">
        {tool === "fabriquer" && <CraftSection games={screen.craft} albumOpen={boost !== null} />}
        {tool === "recycler" && <RecycleSection cards={screen.recyclable} withoutScale={screen.raritiesWithoutScale.map(rarityLabel)} />}
        {tool === "boost" && boost && <XpBoostPanel screen={boost} renderedAt={renderedAt} />}
        {tool === "vitrine" && profile && <ProfileCardsEditor screen={profile} member={member} />}
      </div>
    </div>
  );
}
