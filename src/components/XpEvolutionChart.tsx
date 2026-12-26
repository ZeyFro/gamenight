"use client";

import dynamic from "next/dynamic";

export interface XpEvolutionPoint {
  /** Étiquette courte affichée sur l'axe X (ex. "12/09"). */
  label: string;
  /** XP total cumulé à cette date. */
  xp: number;
}

// recharts (~110 Ko compressés) arrive après la page : le profil s'affiche sans l'attendre.
const Lines = dynamic(() => import("./XpEvolutionChartLines").then((module) => module.XpEvolutionChartLines), { ssr: false });

export function XpEvolutionChart({ data }: { data: XpEvolutionPoint[] }) {
  return <Lines data={data} />;
}
