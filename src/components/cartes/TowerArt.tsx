import { useId, type ReactNode } from "react";

/** Gravures de la Tour (maquette V5.2) : sceau, dos de carte et sachet. Purement décoratif, donc `aria-hidden`. */

const GOLD = ["#986e40", "#ffe7a7", "#fff6da", "#c8924f", "#fff2c3", "#ae7948"];
const EDGE = ["#170e34", "#cfabfb", "#523c84", "#181035", "#543892", "#ded4ff", "#2c215c", "#7354b2", "#1b1234"];
const FOIL = ["#0d0920", "#382576", "#161031", "#100a21", "#302062", "#100c28"];
/** Dos neutre : il ne dit jamais la rareté de la carte. */
const BACK = ["#fff", "#fff5da", "#b3aeff", "#fff5da", "#fff"];

/** Identifiant sûr dans `url(#…)`, unique même si la gravure est affichée plusieurs fois. */
function useSvgId(): string {
  return `tour${useId().replace(/[^\w-]/g, "")}`;
}

function Gradient({ id, stops, ...direction }: { id: string; stops: string[]; x1?: string; x2?: string; y2?: string }) {
  return (
    <linearGradient id={id} {...direction}>
      {stops.map((color, i) => <stop key={i} offset={i / (stops.length - 1)} stopColor={color} />)}
    </linearGradient>
  );
}

function Mirror({ children }: { children: ReactNode }) {
  return <>{children}<g transform="translate(300 0) scale(-1 1)">{children}</g></>;
}

function Seal({ id }: { id: string }) {
  const fill = `url(#${id})`;
  return (
    <g stroke={fill} fill="none">
      <circle cx="150" cy="210" r="87" strokeWidth="1.2" />
      <circle cx="150" cy="210" r="81" strokeDasharray="1 4" />
      {Array.from({ length: 48 }, (_, i) => <path key={i} transform={`rotate(${i * 7.5} 150 210)`} d={`M150 123v-${i % 6 ? 5 : 12}`} />)}
      <Mirror><path d="M150 62L34 210L150 358M150 77L44 210L150 343M150 101L62 210L150 319" /></Mirror>
      <g stroke="none" fill={fill}>
        <path fillRule="evenodd" d="M117 147H130V156H143V147H157V156H170V147H183V168L177 175V202H123V175L117 168Z M132 179H139V193H132ZM146 179H154V193H146ZM161 179H168V193H161Z M116 206H184V213H180V238H120V213H116Z M130 218H138V233H130ZM146 218H154V233H146ZM162 218H170V233H162Z M113 242H187V250H183V274H163V261A13 13 0 0 0 137 261V274H117V250H113Z" />
        <Mirror>
          <path d="M89 208H96V215H103V208H111V225H107V267H92V225H89Z" fillRule="evenodd" />
          <path d="M97 230H102V243H97ZM97 250H102V261H97Z" fill="#211538" />
        </Mirror>
        <path d="M108 278H192V282H108ZM120 286H180V290H120Z" />
      </g>
    </g>
  );
}

/** Sceau seul, dans la couleur du texte : visuel de remplacement d'une carte sans image. */
export function TowerSeal({ className }: { className?: string }) {
  const id = useSvgId();
  return (
    <svg aria-hidden="true" viewBox="30 55 240 310" className={className}>
      <defs><Gradient id={id} stops={["currentColor", "currentColor"]} /></defs>
      <Seal id={id} />
    </svg>
  );
}

export function CardBackArt({ className }: { className?: string }) {
  const id = useSvgId();
  return (
    <svg aria-hidden="true" viewBox="0 0 300 420" className={className}>
      <defs><Gradient id={id} stops={BACK} x2="100%" y2="35%" /></defs>
      <g fill="none" stroke={`url(#${id})`}>
        <rect x="11" y="11" width="278" height="398" rx="14" strokeWidth="2" />
        <Mirror><path strokeWidth="2" d="M150 30H52L30 52V368L52 390H150M22 117L110 22M22 303L110 398M24 24H72L24 72ZM24 396H72L24 348Z" /></Mirror>
        <path d="M150 23L158 39L150 55L142 39ZM150 365L158 381L150 397L142 381Z" fill={`url(#${id})`} />
      </g>
      <Seal id={id} />
    </svg>
  );
}

export function BoosterPackArt({ className }: { className?: string }) {
  const id = useSvgId();
  const [metal, side, crimp] = [`${id}metal`, `${id}tranche`, `${id}pli`];
  return (
    <svg aria-hidden="true" viewBox="0 0 300 420" className={className}>
      <defs>
        <Gradient id={metal} stops={GOLD} x2="100%" y2="35%" />
        <Gradient id={side} stops={EDGE} x2="100%" y2="0%" />
        <Gradient id={id} stops={FOIL} x1="0%" x2="95%" y2="100%" />
        <pattern id={crimp} width="5" height="27" patternUnits="userSpaceOnUse">
          <path d="M1 0V27" stroke="#fff" opacity=".48" />
          <path d="M3 0V27" stroke="#09031b" opacity=".66" strokeWidth="2" />
        </pattern>
      </defs>
      <rect x="1" y="1" width="298" height="418" rx="4" fill={`url(#${side})`} stroke="#cdb3ff" />
      <path fill={`url(#${id})`} d="M3 29H297L290 45V375L297 391H3L10 375V45Z" />
      <path fill={`url(#${crimp})`} d="M2 3H298V27H2ZM2 393H298V417H2Z" />
      <g stroke={`url(#${metal})`} fill="none">
        <path d="M14 37H286V383H14Z" strokeWidth="1.4" />
        <Mirror><path d="M125 54H60L30 84V336L60 366H125M133 48H49L24 73V347L49 372H133M21 109L69 56M21 311L69 364M40 118L134 41M40 302L134 379" /></Mirror>
        {Array.from({ length: 20 }, (_, i) => (
          <path key={i} opacity=".24" strokeWidth=".7" d={`M20 ${105 + i * 11}L150 ${37 + i * 7}L280 ${105 + i * 11}`} />
        ))}
      </g>
      {Array.from({ length: 65 }, (_, i) => (
        <circle key={i} cx={23 + ((i * 149) % 255)} cy={55 + ((i * i * 31) % 309)} r={(40 + (i % 4) * 23) / 100} fill="#fff6d5" opacity=".66" />
      ))}
      <circle cx="150" cy="210" r="88" fill="#100c28" opacity=".82" />
      <Seal id={metal} />
      <g textAnchor="middle" fontFamily="DejaVu Sans, sans-serif" fontWeight="bold" fill="#fff2ce">
        <path d="M63 44H237V74H63Z" fill="#18102f" />
        <text x="152" y="65" fontSize="17" letterSpacing="4">GAMENIGHT</text>
        <path d="M53 328H247V378H53Z" fill="#17102e" />
        <text x="152" y="350" fontSize="18" letterSpacing="4">THE TOWER</text>
        <text x="152" y="370" fontSize="10" letterSpacing="3">5 CARTES</text>
      </g>
    </svg>
  );
}
