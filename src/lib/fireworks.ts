/**
 * Feux d'artifice de victoire, dessinés à la main : des fusées montent avec leur traînée, explosent en gerbes,
 * les étincelles ralentissent puis retombent. `createShow` est la simulation (sans canvas), `launchFireworks` l'affiche.
 */
export type Burst = "pivoine" | "anneau" | "saule" | "crepitant";

export interface Spark {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color: string;
  drag: number;
  weight: number;
  twinkle: boolean;
}
export interface Rocket {
  x0: number;
  y0: number;
  x: number;
  y: number;
  top: number;
  at: number;
  flight: number;
  drift: number;
  color: string;
  burst: Burst;
  done: boolean;
}
export interface Flash {
  x: number;
  y: number;
  age: number;
  color: string;
}

const GOLD = "#ffc45c";
const PALETTE = ["#ff5fa2", "#5ce1ff", "#b07bff", "#7dff9b", GOLD, "#ff7a4d"];
const PLAN: readonly { at: number; x: number; y: number; burst: Burst; color: number }[] = [
  { at: 0, x: 0.3, y: 0.3, burst: "pivoine", color: 0 },
  { at: 0.3, x: 0.72, y: 0.22, burst: "anneau", color: 1 },
  { at: 0.65, x: 0.52, y: 0.36, burst: "crepitant", color: 4 },
  { at: 1.1, x: 0.2, y: 0.2, burst: "pivoine", color: 3 },
  { at: 1.45, x: 0.78, y: 0.34, burst: "pivoine", color: 2 },
  // Bouquet final.
  { at: 2.1, x: 0.25, y: 0.27, burst: "pivoine", color: 1 },
  { at: 2.25, x: 0.75, y: 0.25, burst: "pivoine", color: 5 },
  { at: 2.4, x: 0.5, y: 0.17, burst: "saule", color: 4 },
];
/** Au-delà, tout est retiré de la page quoi qu'il arrive. */
export const SHOW_SECONDS = 6;

export function createShow(width: number, height: number, random: () => number = Math.random) {
  const reach = Math.min(width * 0.42, height * 0.27, 300);
  const density = width < 700 ? 0.75 : 1;
  const gravity = height * 0.2;
  const rockets: Rocket[] = PLAN.map((shot) => {
    const x = width * (shot.x + (random() - 0.5) * 0.08);
    return { x0: x + (random() - 0.5) * width * 0.16, y0: height + 12, x, y: height + 12, top: height * shot.y, at: shot.at, flight: 0.85 + random() * 0.2, drift: x, color: PALETTE[shot.color], burst: shot.burst, done: false };
  });
  let sparks: Spark[] = [];
  let flashes: Flash[] = [];
  let time = 0;

  const spark = (x: number, y: number, vx: number, vy: number, life: number, size: number, color: string, drag: number, weight: number, twinkle = false) =>
    sparks.push({ x, y, px: x, py: y, vx, vy, age: 0, life, size, color, drag, weight, twinkle });

  function explode({ x, y, color, burst }: Rocket) {
    flashes.push({ x, y, age: 0, color });
    const count = Math.round((burst === "anneau" ? 80 : burst === "saule" ? 150 : 170) * density);
    const drag = burst === "saule" ? 1.5 : 2.7;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + random() * 0.09;
      // Une sphère vue de face : beaucoup d'étincelles au bord, quelques-unes au centre.
      const depth = burst === "anneau" ? 1 : Math.sqrt(1 - (random() * 2 - 1) ** 2);
      const speed = reach * drag * depth * (burst === "anneau" ? 1 : 0.86 + random() * 0.2);
      const life = burst === "saule" ? 1.9 + random() * 0.7 : 1.15 + random() * 0.6;
      spark(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed * (burst === "anneau" ? 0.55 : 1), life, burst === "saule" ? 2.4 : 3, color, drag, burst === "saule" ? 0.75 : 1, burst === "crepitant" || random() < 0.2);
    }
    if (burst === "pivoine" || burst === "anneau") {
      for (let i = 0; i < 55 * density; i++) {
        const angle = random() * Math.PI * 2,
          speed = reach * 2.7 * 0.45 * Math.sqrt(random());
        spark(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, 0.8 + random() * 0.5, 2.2, "#fff4d6", 2.7, 1, true);
      }
    }
  }

  function step(dt: number) {
    time += dt;
    for (const rocket of rockets) {
      if (rocket.done || time < rocket.at) continue;
      const u = Math.min(1, (time - rocket.at) / rocket.flight);
      const px = rocket.x,
        py = rocket.y;
      // Elle part vite et ralentit en arrivant en haut.
      rocket.y = rocket.y0 + (rocket.top - rocket.y0) * (1 - (1 - u) ** 2);
      rocket.x = rocket.x0 + (rocket.drift - rocket.x0) * u + Math.sin(u * 18) * 2 * (1 - u);
      // Traînée de braises derrière la fusée.
      for (let i = 0; i < 3; i++) {
        const q = random();
        spark(px + (rocket.x - px) * q, py + (rocket.y - py) * q, (random() - 0.5) * 34, random() * 60, 0.25 + random() * 0.35, 1.6, GOLD, 2, 0.6, true);
      }
      if (u === 1) {
        rocket.done = true;
        explode(rocket);
      }
    }
    for (const s of sparks) {
      s.age += dt;
      s.px = s.x;
      s.py = s.y;
      const slow = Math.exp(-s.drag * dt);
      s.vx *= slow;
      s.vy = s.vy * slow + gravity * s.weight * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
    sparks = sparks.filter((s) => s.age < s.life);
    for (const flash of flashes) flash.age += dt;
    flashes = flashes.filter((flash) => flash.age < 0.45);
  }

  return {
    step,
    rockets,
    get sparks() {
      return sparks;
    },
    get flashes() {
      return flashes;
    },
    get done() {
      return time >= SHOW_SECONDS || (rockets.every((r) => r.done) && sparks.length === 0);
    },
  };
}

function glow(color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const c = canvas.getContext("2d");
  if (c) {
    const v = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    v.addColorStop(0, "#ffffff");
    v.addColorStop(0.12, color);
    v.addColorStop(0.4, color + "44");
    v.addColorStop(1, color + "00");
    c.fillStyle = v;
    c.fillRect(0, 0, 64, 64);
  }
  return canvas;
}

let stopCurrent: (() => void) | null = null;

/** Un voile de nuit par-dessus la page (les couleurs ressortent aussi en thème clair), sans bloquer les clics. */
export function launchFireworks(): void {
  stopCurrent?.();
  const layer = document.createElement("div");
  layer.dataset.gnFireworks = "";
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;z-index:2147483000;pointer-events:none;opacity:0;transition:opacity .35s";
  const veil = document.createElement("div");
  veil.style.cssText = "position:absolute;inset:0;background:radial-gradient(ellipse at 50% 35%,#171442e6,#05040ff2)";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
  // Les traînées s'effacent sur le canvas seul, jamais sur le voile.
  layer.append(veil, canvas);
  const g = canvas.getContext("2d");
  if (!g) return;
  const width = window.innerWidth,
    height = window.innerHeight,
    scale = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.lineCap = "round";
  const show = createShow(width, height);
  const sprites = new Map<string, HTMLCanvasElement>();
  const sprite = (color: string) => sprites.get(color) ?? sprites.set(color, glow(color)).get(color)!;
  let frame = 0;
  let previous = performance.now();
  let elapsed = 0;
  let leaving = false;

  const stop = () => {
    cancelAnimationFrame(frame);
    clearTimeout(limit);
    layer.remove();
    if (stopCurrent === stop) stopCurrent = null;
  };
  // Onglet masqué ou image figée : le voile ne reste jamais sur la page.
  const limit = setTimeout(stop, (SHOW_SECONDS + 1) * 1000);

  const draw = (now: number) => {
    const dt = Math.min(Math.max(0, now - previous), 50) / 1000;
    previous = now;
    elapsed += dt;
    show.step(dt);
    g.globalCompositeOperation = "destination-out";
    g.fillStyle = `rgba(0,0,0,${1 - 0.86 ** (dt * 60)})`;
    g.fillRect(0, 0, width, height);
    g.globalCompositeOperation = "lighter";
    for (const flash of show.flashes) {
      const size = 90 + flash.age * 700;
      g.globalAlpha = 0.55 * (1 - flash.age / 0.45);
      g.drawImage(sprite(flash.color), flash.x - size, flash.y - size, size * 2, size * 2);
    }
    for (const s of show.sparks) {
      const left = 1 - s.age / s.life;
      const blink = s.twinkle && left < 0.6 ? (Math.sin(s.age * 45 + s.x) > 0 ? 1 : 0.15) : 1;
      g.globalAlpha = Math.min(1, left * 2.2) * blink;
      g.strokeStyle = s.color;
      g.lineWidth = s.size * (0.4 + 0.6 * left);
      g.beginPath();
      g.moveTo(s.px, s.py);
      g.lineTo(s.x, s.y);
      g.stroke();
      const head = s.size * 3.2 * (0.35 + left);
      g.drawImage(sprite(s.color), s.x - head, s.y - head, head * 2, head * 2);
    }
    g.globalAlpha = 1;
    for (const rocket of show.rockets) {
      if (!rocket.done && rocket.y < height) g.drawImage(sprite(GOLD), rocket.x - 11, rocket.y - 11, 22, 22);
    }
    if (!leaving && (show.done || elapsed > SHOW_SECONDS - 0.5)) {
      leaving = true;
      layer.style.opacity = "0";
      setTimeout(stop, 400);
    }
    frame = requestAnimationFrame(draw);
  };

  document.body.append(layer);
  stopCurrent = stop;
  frame = requestAnimationFrame((now) => {
    layer.style.opacity = "1";
    previous = now;
    frame = requestAnimationFrame(draw);
  });
}
