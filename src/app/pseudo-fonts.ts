import { Bangers, Press_Start_2P, Orbitron, Creepster, Pacifico, Cinzel, Permanent_Marker, Righteous, Audiowide, Special_Elite, UnifrakturMaguntia, Bungee } from "next/font/google";

/**
 * Polices de pseudo du catalogue (`font-*`, profile-cosmetics.ts). `preload: false` : le navigateur ne télécharge un fichier que si
 * un pseudo affiché l'utilise. next/font les héberge avec le site : aucune requête vers Google chez le visiteur.
 */
const comic = Bangers({ variable: "--pf-comic", subsets: ["latin"], weight: "400", preload: false });
const arcade = Press_Start_2P({ variable: "--pf-arcade", subsets: ["latin"], weight: "400", preload: false });
const starship = Orbitron({ variable: "--pf-starship", subsets: ["latin"], preload: false });
const horror = Creepster({ variable: "--pf-horror", subsets: ["latin"], weight: "400", preload: false });
const surf = Pacifico({ variable: "--pf-surf", subsets: ["latin"], weight: "400", preload: false });
const empire = Cinzel({ variable: "--pf-empire", subsets: ["latin"], preload: false });
const marker = Permanent_Marker({ variable: "--pf-marker", subsets: ["latin"], weight: "400", preload: false });
const retro = Righteous({ variable: "--pf-retro", subsets: ["latin"], weight: "400", preload: false });
const racing = Audiowide({ variable: "--pf-racing", subsets: ["latin"], weight: "400", preload: false });
const typewriter = Special_Elite({ variable: "--pf-typewriter", subsets: ["latin"], weight: "400", preload: false });
const gothic = UnifrakturMaguntia({ variable: "--pf-gothic", subsets: ["latin"], weight: "400", preload: false });
const poster = Bungee({ variable: "--pf-poster", subsets: ["latin"], weight: "400", preload: false });

export const pseudoFontVariables = [comic, arcade, starship, horror, surf, empire, marker, retro, racing, typewriter, gothic, poster].map((font) => font.variable).join(" ");
