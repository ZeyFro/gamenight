import { FAR, MAIN, SUMMIT_TOP, light, project, screenY, summitView } from "./terrain";
import { clamp, ease } from "./timeline";

/**
 * Le décor de l'acte du Sommet, plan par plan : ciel et aurore, chaîne lointaine, brume, la montagne (nuit puis aube),
 * crête et sapins au premier plan, neige qui tombe. `p` de 0 à 1 déroule l'acte ; `p = 1` avec `revealed` sert de fond aux cartes.
 */
export interface SummitPainter {
  /** Taille pour laquelle le décor a été composé : la scène l'étire si son canvas change de résolution. */
  width: number;
  height: number;
  /** Temps mis à calculer le relief et à composer le décor, en millisecondes : mesure la vitesse de l'appareil. */
  buildMs?: number;
  /** `lite` : version allégée pour un appareil lent, même déroulé avec moins de couches. */
  paint(g: CanvasRenderingContext2D, t: number, p: number, revealed?: boolean, lite?: boolean): void;
}

const tau = Math.PI * 2;
const noise = (i: number) => Math.abs(Math.sin(91.7 * i + 4.1) * 4375.8) % 1;
const between = (p: number, from: number, to: number) => {
  const x = clamp((p - from) / (to - from));
  return x * x * (3 - 2 * x);
};

function surface(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext("2d");
  return context ? { canvas, context } : null;
}

/** Tache floue réutilisée pour la brume, la neige et les halos. */
function blob(color: string, core = "cc") {
  const s = surface(128, 128);
  if (!s) return null;
  const v = s.context.createRadialGradient(64, 64, 0, 64, 64, 64);
  v.addColorStop(0, color + core);
  v.addColorStop(0.45, color + "55");
  v.addColorStop(1, color + "00");
  s.context.fillStyle = v;
  s.context.fillRect(0, 0, 128, 128);
  return s.canvas;
}

function curtain(color: string) {
  const s = surface(4, 256);
  if (!s) return null;
  const v = s.context.createLinearGradient(0, 0, 0, 256);
  v.addColorStop(0, color + "00");
  v.addColorStop(0.45, color + "44");
  v.addColorStop(0.85, color + "cc");
  v.addColorStop(0.9, "#eafff5aa");
  v.addColorStop(1, color + "00");
  s.context.fillStyle = v;
  s.context.fillRect(0, 0, 4, 256);
  return s.canvas;
}

let kept: SummitPainter | null = null;

/** Le relief est gardé d'une ouverture à l'autre : il n'est recalculé que si la forme de l'écran change. */
export function summitPainter(w: number, h: number): SummitPainter | null {
  if (!kept || Math.abs(kept.width / kept.height - w / h) > 0.03) {
    const start = performance.now();
    kept = createSummitPainter(w, h);
    if (kept) kept.buildMs = performance.now() - start;
  }
  return kept;
}

function createSummitPainter(w: number, h: number): SummitPainter | null {
  // Le relief est calculé à une taille bornée, puis agrandi : le téléphone n'a jamais plus d'un million de points à éclairer.
  const scale = Math.min(1, (w < h ? 480 : 900) / w);
  const lw = Math.round(w * scale),
    lh = Math.round(h * scale);
  const view = summitView(lw, lh);

  const sprite = (data: Uint8ClampedArray) => {
    const s = surface(lw, lh);
    if (!s) return null;
    const image = s.context.createImageData(lw, lh);
    image.data.set(data);
    s.context.putImageData(image, 0, 0);
    return s.canvas;
  };
  const far = project(light(FAR, 0.16), view);
  const main = project(light(MAIN), view);
  const farNight = sprite(far.night),
    farDawn = sprite(far.dawn),
    night = sprite(main.night),
    dawn = sprite(main.dawn);
  const sweep = surface(lw, lh),
    near = surface(lw, lh);
  const mist = blob("#c9c4ff", "88"),
    rose = blob("#ffb4c0", "88"),
    flake = blob("#ffffff", "ff"),
    warm = blob("#ffd9a0"),
    white = blob("#fff6ea", "ff");
  const curtains = ["#3dffb0", "#39d6ff", "#b36bff"].map(curtain);
  // Ciel, aurore, lueurs et rayons sont peints en petit puis agrandis en une fois : tout y est flou par nature.
  const aw = Math.ceil(w / 4),
    ah = Math.ceil(h / 4);
  const veils = surface(aw, ah);
  if (!farNight || !farDawn || !night || !dawn || !sweep || !near || !mist || !rose || !flake || !warm || !white || !veils || curtains.some((c) => !c)) return null;
  paintForeground(near.context, lw, lh);

  const peak = { x: w / 2, y: screenY(view, MAIN.height(SUMMIT_TOP.x, SUMMIT_TOP.z), SUMMIT_TOP.z) / scale };
  /** Au-dessus : ciel seul dans les plans de montagne. */
  const top = Math.max(0, peak.y / h - 0.04);

  function puff(g: CanvasRenderingContext2D, image: HTMLCanvasElement, x: number, y: number, rx: number, ry: number, alpha: number) {
    g.globalAlpha = clamp(alpha);
    g.drawImage(image, x - rx, y - ry, rx * 2, ry * 2);
    g.globalAlpha = 1;
  }

  /** Un plan agrandi autour de la cime : plus il est proche, plus il grandit vite. `from` : haut de la bande occupée (0 à 1). */
  function plane(g: CanvasRenderingContext2D, image: HTMLCanvasElement, zoom: number, alpha = 1, from = 0, shift = 0) {
    g.globalAlpha = clamp(alpha);
    g.drawImage(image, 0, from * lh, lw, (1 - from) * lh, peak.x * (1 - zoom), peak.y * (1 - zoom) + shift + from * h * zoom, w * zoom, (1 - from) * h * zoom);
    g.globalAlpha = 1;
  }

  function sky(g: CanvasRenderingContext2D, stops: string[], alpha: number) {
    if (alpha <= 0) return;
    const v = g.createLinearGradient(0, 0, 0, h * 0.72);
    stops.forEach((color, i) => v.addColorStop(i / (stops.length - 1), color));
    g.globalAlpha = clamp(alpha);
    g.fillStyle = v;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
  }

  function paint(g: CanvasRenderingContext2D, t: number, p: number, revealed = false, lite = false) {
    const sunrise = between(p, 0.2, 0.7),
      aurora = between(p, 0.02, 0.4),
      blaze = between(p, 0.5, 0.82),
      flash = revealed ? 0 : between(p, 0.86, 1),
      push = ease(p),
      unit = Math.min(w, h);
    g.save();
    // Le fond, en coordonnées de l'écran dans une toile quatre fois plus petite.
    const v = veils!.context;
    v.setTransform(aw / w, 0, 0, ah / h, 0, 0);
    v.globalCompositeOperation = "source-over";
    if (sunrise < 1) sky(v, ["#01020c", "#070d2e", "#132053", "#26336b"], 1);
    sky(v, ["#090a2c", "#2c1d62", "#7a3a80", "#f0787a", "#ffc27d"], sunrise);

    // Aurore : trois rideaux de rayons qui ondulent derrière la montagne.
    v.globalCompositeOperation = "screen";
    const column = w / aw;
    const step = lite ? 3 : 1;
    curtains.forEach((image, n) => {
      for (let i = 0; i < aw; i += step) {
        const u = i / aw;
        const base = h * (0.21 + n * 0.075) + Math.sin(u * (5 + n * 2) + t * 0.55 + n * 2) * h * 0.06 + Math.sin(u * 13 - t * 0.9) * h * 0.018;
        const tall = h * (0.2 + 0.1 * Math.sin(u * 7 + t * 0.4 + n)) * (0.4 + 0.6 * aurora);
        const ray = 0.6 + 0.4 * Math.sin(u * 47 + n * 5 + t * 2.1) * Math.sin(u * 19 - t * 1.3);
        v.globalAlpha = clamp(aurora * ray * (0.85 - n * 0.16) * (1 - sunrise * 0.4));
        v.drawImage(image!, i * column, base - tall, column * step, tall);
      }
    });
    v.globalAlpha = 1;

    // Soleil levant, hors champ à gauche : c'est lui qui éclaire les faces.
    puff(v, warm!, w * -0.02, h * 0.6, unit * 0.85, unit * 0.55, sunrise * 0.85);
    // Rayons qui jaillissent derrière la cime : la montagne les découpe.
    if (blaze > 0) {
      const length = Math.max(w, h);
      const beams = lite ? 9 : 18;
      for (let i = 0; i < beams; i++) {
        const angle = (i / beams) * tau + t * 0.11,
          width = 0.035 + noise(i + 5) * 0.06;
        const beam = v.createRadialGradient(peak.x, peak.y, 0, peak.x, peak.y, length * (0.45 + 0.4 * noise(i + 9)));
        beam.addColorStop(0, "#fff3d8");
        beam.addColorStop(0.35, "#ffc78a66");
        beam.addColorStop(1, "#ffc78a00");
        v.fillStyle = beam;
        v.globalAlpha = blaze * (0.22 + 0.16 * Math.sin(t * 2 + i * 3));
        v.beginPath();
        v.moveTo(peak.x, peak.y);
        v.arc(peak.x, peak.y, length, angle - width, angle + width);
        v.closePath();
        v.fill();
      }
      v.globalAlpha = 1;
      puff(v, white!, peak.x, peak.y, unit * 0.42 * blaze, unit * 0.42 * blaze, blaze * 0.9);
    }
    g.globalCompositeOperation = "source-over";
    g.drawImage(veils!.canvas, 0, 0, w, h);

    for (let i = 0; i < (lite ? 80 : 260); i++) {
      const size = (noise(i + 2) ** 3 * 2.2 + 0.6) * (unit / 700);
      g.globalAlpha = (0.35 + 0.65 * Math.abs(Math.sin(t * 1.7 + i))) * (1 - sunrise * 0.65) * between(p, 0, 0.12);
      g.fillStyle = "#eef2ff";
      g.fillRect(noise(i) * w, noise(i + 1) ** 1.4 * h * 0.45, size, size);
    }
    g.globalAlpha = 1;

    const farZoom = 1 + push * 0.035;
    if (sunrise < 1) plane(g, farNight!, farZoom, 1, top);
    if (sunrise > 0) plane(g, farDawn!, farZoom, sunrise, top);
    // Mer de nuages entre la chaîne lointaine et la montagne.
    for (let i = 0; i < (lite ? 4 : 9); i++) {
      const x = ((noise(i + 30) + t * 0.012 * (1 + noise(i))) % 1.3) * w - w * 0.15;
      puff(g, mist!, x, h * (0.65 + noise(i + 31) * 0.05), unit * 0.42, unit * 0.07, 0.34);
      if (sunrise > 0 && !lite) puff(g, rose!, x + unit * 0.1, h * (0.645 + noise(i + 31) * 0.05), unit * 0.3, unit * 0.045, 0.4 * sunrise);
    }

    // La montagne : de nuit, puis l'aube qui descend de la cime vers la vallée.
    const zoom = 1 + push * 0.085;
    if (sunrise < 1) plane(g, night!, zoom, 1, top);
    // Allégé : l'aube remplace la nuit par un fondu, sans la toile intermédiaire qui la fait descendre de la cime.
    if (sunrise >= 1 || (lite && sunrise > 0)) plane(g, dawn!, zoom, sunrise, top);
    else if (sunrise > 0) {
      const s = sweep!.context;
      s.globalCompositeOperation = "source-over";
      s.clearRect(0, 0, lw, lh);
      s.drawImage(dawn!, 0, 0);
      const edge = peak.y * scale + sunrise * sunrise * lh * 1.15;
      const v = s.createLinearGradient(0, edge - lh * 0.16, 0, edge + lh * 0.02);
      v.addColorStop(0, "#000f");
      v.addColorStop(1, "#0000");
      s.globalCompositeOperation = "destination-in";
      s.fillStyle = v;
      s.fillRect(0, 0, lw, lh);
      plane(g, sweep!.canvas, zoom, 1, top);
    }

    for (let i = 0; i < (lite ? 3 : 7); i++) {
      const x = ((noise(i + 60) - t * 0.02 * (0.6 + noise(i))) % 1.4) * w;
      puff(g, mist!, (x + w * 1.4) % (w * 1.4) - w * 0.2, h * (0.74 + noise(i + 61) * 0.07), unit * 0.5, unit * 0.075, 0.42);
    }
    plane(g, near!.canvas, 1 + push * 0.17, 1, 0.68, h * 0.025 * (1 - push));

    // La cime s'embrase : étoile, reflet horizontal, ondes.
    if (blaze > 0) {
      g.globalCompositeOperation = "screen";
      const tip = peak.y - unit * 0.006;
      const beat = 1 + 0.08 * Math.sin(t * 7);
      puff(g, white!, peak.x, tip, unit * 0.075 * blaze * beat, unit * 0.075 * blaze * beat, 1);
      puff(g, white!, peak.x, tip, unit * 0.55 * blaze, unit * 0.007, blaze);
      puff(g, white!, peak.x, tip - unit * 0.1 * blaze, unit * 0.009, unit * 0.45 * blaze, blaze);
      g.globalCompositeOperation = "source-over";
    }

    // Neige : trois profondeurs, les flocons proches sont gros, flous et rapides.
    const layers = [
      { count: w < 700 ? 110 : 220, size: 0.0022, speed: 0.045, alpha: 0.65 },
      { count: w < 700 ? 45 : 90, size: 0.0048, speed: 0.09, alpha: 0.75 },
      { count: w < 700 ? 9 : 18, size: 0.017, speed: 0.19, alpha: 0.4 },
    ];
    layers.forEach((layer, n) => {
      for (let i = 0; i < layer.count / (lite ? 3 : 1); i++) {
        const seed = i + n * 500;
        const y = ((noise(seed + 1) + t * layer.speed * (0.7 + 0.6 * noise(seed + 2))) % 1) * (h * 1.1) - h * 0.05;
        const x = ((noise(seed) + t * 0.012 * (n + 1) + Math.sin(t * 1.3 + seed) * 0.006) % 1) * w;
        const size = unit * layer.size * (0.6 + noise(seed + 3));
        puff(g, flake!, x, y, size, size, layer.alpha);
      }
    });

    // Lever de rideau, assombrissement derrière les cartes, puis l'éclair qui mène à la révélation.
    const veil = revealed ? 0.34 : 1 - between(p, 0, 0.1);
    if (veil > 0) {
      g.globalAlpha = veil;
      g.fillStyle = "#04030d";
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 1;
    }
    if (flash > 0) {
      puff(g, white!, peak.x, peak.y, unit * 2.4 * flash, unit * 2.4 * flash, flash);
      g.globalAlpha = flash ** 2;
      g.fillStyle = "#fff6ee";
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 1;
    }
    g.restore();
  }

  return { width: w, height: h, paint };
}

/** Premier plan : deux crêtes enneigées dans l'ombre et leurs sapins en contre-jour. */
function paintForeground(g: CanvasRenderingContext2D, w: number, h: number) {
  const ridge = (base: number, lift: number, color: string, rim: string, seed: number, trees: number) => {
    // Le centre reste bas : la montagne et la légende ne sont jamais masquées.
    const at = (u: number) =>
      h * (base - lift * Math.abs(u - 0.5) ** 1.7 * 3 + 0.012 * Math.sin(u * 17 + seed) + 0.005 * Math.sin(u * 47 + seed * 3));
    for (let i = 0; i < trees; i++) {
      const side = i % 2 ? 1 : 0;
      const u = side ? 1 - noise(seed + i) ** 1.5 * 0.34 : noise(seed + i) ** 1.5 * 0.34;
      const tall = h * (0.035 + 0.06 * noise(seed + i + 40)) * (0.5 + Math.abs(u - 0.5));
      const x = u * w,
        foot = at(u) + tall * 0.12;
      g.beginPath();
      g.moveTo(x, foot - tall);
      for (let k = 1; k <= 6; k++) {
        const y = foot - tall + (tall * k) / 6,
          half = (tall * 0.27 * k) / 6;
        g.lineTo(x + half, y);
        g.lineTo(x + half * 0.45, y - tall * 0.035);
      }
      for (let k = 6; k >= 1; k--) {
        const y = foot - tall + (tall * k) / 6,
          half = (tall * 0.27 * k) / 6;
        g.lineTo(x - half * 0.45, y - tall * 0.035);
        g.lineTo(x - half, y);
      }
      g.closePath();
      g.fillStyle = color;
      g.fill();
    }
    g.beginPath();
    g.moveTo(0, h);
    for (let i = 0; i <= 60; i++) g.lineTo((i / 60) * w, at(i / 60));
    g.lineTo(w, h);
    g.closePath();
    const v = g.createLinearGradient(0, h * (base - lift * 0.6), 0, h);
    v.addColorStop(0, color);
    v.addColorStop(1, "#02020a");
    g.fillStyle = v;
    g.fill();
    g.beginPath();
    for (let i = 0; i <= 60; i++) g.lineTo((i / 60) * w, at(i / 60));
    g.strokeStyle = rim;
    g.lineWidth = Math.max(1, h * 0.002);
    g.stroke();
  };
  // La vallée reste dans l'ombre : elle cache le bas du relief.
  const valley = g.createLinearGradient(0, h * 0.74, 0, h * 0.875);
  valley.addColorStop(0, "#1b1a4600");
  valley.addColorStop(0.65, "#1b1a46d9");
  valley.addColorStop(1, "#111132");
  g.fillStyle = valley;
  g.fillRect(0, h * 0.74, w, h * 0.26);
  ridge(0.855, 0.12, "#141538", "#8f8fd066", 3, 26);
  ridge(0.945, 0.15, "#080818", "#6d6db055", 17, 20);
}
