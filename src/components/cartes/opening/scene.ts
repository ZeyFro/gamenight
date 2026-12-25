import { RARITY_DISPLAY, RARITY_ORDER } from "@/lib/tcg/rarity-display";
import { clamp, ease, type OpeningRoute } from "./timeline";

/**
 * Scène de l'ouverture, portée telle quelle de la maquette V5.2 : les nombres SONT le dessin, ne pas les « ranger ».
 * `intro` (le suspense) n'utilise que la palette neutre ; `draw` (la révélation) prend les couleurs de la rareté `r` (0 à 5).
 */
export interface Scene {
  draw(t: number, k: number, b: number, settled?: boolean): void;
  resize(scale?: number): void;
  /** Acte du Sommet (`t` en secondes, `p` de 0 à 1) : la montagne, l'aurore, l'étoile, puis l'éclair qui mène à la révélation. */
  summit(t: number, p: number): void;
  intro(elapsed: number, length: number, route: OpeningRoute): { label: string; lock: number; turn: number; out: number; rise: number };
}

const tau = Math.PI * 2;
const rainbow = ["#5bfff7", "#688bff", "#c68fff", "#ff78bc", "#ffb478", "#fbff9c", "#7affc3"];
const noise = (i: number) => Math.abs(Math.sin(973.13 * i + 1.23) * 3542.9) % 1;
export function createScene(canvas: HTMLCanvasElement, r: number): Scene | null {
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) return null;
  const g = context;
  const { ink, light } = RARITY_DISPLAY[RARITY_ORDER[r]],
    spectrum = (i: number) => (r === 5 ? rainbow[i % 7] : i % 3 ? ink : light);
  const textures = new Map<string, HTMLCanvasElement>();
  let w = 0,
    h = 0,
    u = 0;
  let resolution = 1;
  function resize(scale = resolution) {
    resolution = scale;
    const factor = resolution * Math.min(devicePixelRatio || 1.25, 1.5, Math.sqrt(900000 / (innerWidth * innerHeight)));
    w = canvas.width = Math.round(innerWidth * factor);
    h = canvas.height = Math.round(innerHeight * factor);
    u = Math.min(w * 0.77, h) * 0.29;
  }
  resize();
  function glow(x: number, y: number, a: number, b: number, color: string, p = 1, angle = 0) {
    let texture = textures.get(color);
    if (!texture) {
      const el = document.createElement("canvas");
      el.width = el.height = 192;
      const c = el.getContext("2d");
      if (!c) return;
      const v = c.createRadialGradient(96, 96, 0, 96, 96, 96);
      ["ff", "a0", "49", "1b", "00"].forEach((alpha, i) => v.addColorStop([0, 0.12, 0.34, 0.63, 1][i], color + alpha));
      c.fillStyle = v;
      c.fillRect(0, 0, 192, 192);
      textures.set(color, el);
      texture = el;
    }
    g.save();
    g.globalAlpha = clamp(p);
    g.translate(x, y);
    if (angle) g.rotate(angle);
    g.drawImage(texture, -a, -b, a * 2, b * 2);
    g.restore();
  }
  function stroke(points: number[], c: string, size: number, alpha: number) {
    g.beginPath();
    g.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
    g.strokeStyle = c;
    g.lineWidth = size;
    g.globalAlpha = clamp(alpha);
    g.stroke();
    g.globalAlpha = 1;
  }
  function ellipse(x: number, y: number, a: number, b: number, c: string, size: number, alpha: number, rotation = 0) {
    g.beginPath();
    g.ellipse(x, y, a, b, rotation, 0, tau);
    g.strokeStyle = c;
    g.lineWidth = size;
    g.globalAlpha = clamp(alpha);
    g.stroke();
    g.globalAlpha = 1;
  }
  function star(x: number, y: number, z: number, c: string, p: number) {
    glow(x, y, z * 4, z * 4, c, p * 0.6);
    glow(x, y, z * 2, z * 0.15, "#ffffff", p);
    glow(x, y, z * 0.17, z * 2.7, "#ffffff", p);
  }
  // Galeries de la Tour en contre-jour
  function gallery(t: number, k: number, shade: string) {
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side, 1);
      for (let j = 0; j < 7; j++) {
        const x = (0.79 + j * 0.32 + j * j * 0.047) * (1 + k * 0.11),
          y = 1.05 + j * 0.07;
        g.globalAlpha = 0.6;
        g.fillStyle = "#070618";
        g.fillRect(x, -5, 0.14 + j * 0.04, 5 + y);
        g.globalAlpha = 1;
        stroke([x, y, x, -0.36 - j * 0.15, x - 0.18, -0.71 - j * 0.15, 0, -1.34 - j * 0.26], shade, 0.004, 0.24);
        stroke([x + 0.048, y, x + 0.048, -0.33 - j * 0.15, x - 0.21, -0.8 - j * 0.15, 0, -1.39 - j * 0.26], shade, 0.009, 0.12);
        glow(x, 0, 0.066, 2.4, shade, 0.24);
        stroke([x, y, x + 0.18, y + 0.09, 6, y + 0.09], shade, 0.006, 0.42);
      }
      g.restore();
    }
    for (let j = 0; j < 7; j++) {
      const a = 0.72 + j * j * 0.068;
      ellipse(0, 1.035, a, a * 0.132, shade, j % 3 === 0 ? 0.009 : 0.003, 0.44);
    }
    glow(0, 1.04, 2, 0.095, shade, 0.75);
    glow(0, 1.22, 0.55, 1.17, shade, 0.25);
  }
  // Bleu : double courant. Violet : occultation. Or : éventail solaire.
  function sigil(t: number, k: number, burst: number) {
    const radius = 0.66 + k * 0.35 + burst * 0.23;
    if (r === 0) {
      for (let i = 0; i < 5; i++) glow(Math.sin(i * 7 + t) * 0.74, 0.35, 1.5, 0.07, light, 0.35, -1.15);
    }
    if (r === 1) {
      for (let j = 0; j < 2; j++)
        for (let i = 0; i < 55; i++) {
          const a = t * 3 + i * 0.038 + j * 3.14,
            x = Math.cos(a) * 1.32,
            y = Math.sin(a) * 0.5 - 0.55 * x;
          glow(x, y, 0.22, 0.025, light, 0.008 * i, Math.atan2(0.5 * Math.cos(a) + 0.72 * Math.sin(a), -1.32 * Math.sin(a)));
          if (i === 54) star(x, y, 0.11, "#ffffff", 1);
        }
    }
    if (r === 2) {
      glow(0, 0, radius * 1.86, radius * 1.86, ink, 0.88);
      g.globalCompositeOperation = "source-over";
      g.beginPath();
      g.arc(0, 0, radius * 0.87, 0, tau);
      g.fillStyle = "#100926";
      g.fill();
      g.globalCompositeOperation = "lighter";
      for (let i = 0; i < 7; i++) ellipse(0, 0, radius * (0.87 + 0.02 * i), radius * 0.87, i % 2 ? light : ink, 0.008, 0.69 - i * 0.07, t + i);
      for (let j = 0; j < 2; j++) {
        const a = t * 2 + Math.PI * j;
        star(Math.cos(a) * radius * 0.87, Math.sin(a) * radius * 0.87, 0.15, light, 0.95);
      }
    }
    if (r === 3) {
      for (let i = 0; i < 80; i++) {
        const a = (i / 80) * tau + t * 0.09,
          d = radius * (i % 5 === 0 ? 1.7 : 1.04 + noise(i) * 0.33);
        const x = Math.cos(a),
          y = Math.sin(a);
        stroke([x * 0.62, y * 0.62, x * d, y * d], light, i % 5 === 0 ? 0.012 : 0.004, 0.76);
        if (i % 5 === 0) glow(x * d, y * d, 0.32, 0.022, light, 0.84, a);
      }
      for (let i = 0; i < 3; i++) ellipse(0, 0, radius + i * 0.04, radius + i * 0.04, light, 0.006, 0.55);
    }
    // Mythique : des arcs de plasma se ramifient dans les braises
    if (r === 4) {
      for (let j = 0; j < 4; j++) {
        g.save();
        g.rotate(j * Math.PI * 0.5 - 0.42 + Math.sin(t * 4) * 0.17);
        const points: number[] = [];
        for (let i = 0; i < 29; i++) {
          const x = i * 0.094,
            y = (noise(31 * j + i + Math.floor(t * 13)) - 0.5) * 0.24 + Math.sin(j * 6 + x * 6 + t * 3) * 0.125;
          points.push(x, y);
          if (i % 3 === 0) glow(x, y, 0.34, 0.125, ink, 0.45);
          if (i % 8 === 3) {
            const turn = noise(i + j) > 0.5 ? 1 : -1;
            stroke(
              [x, y, x + 0.13, y + 0.11 * turn, x + 0.16, y + 0.083 * turn, x + 0.26, y + 0.24 * turn, x + 0.36, y + 0.29 * turn],
              light,
              0.004,
              0.72,
            );
          }
        }
        stroke(points, ink, 0.034, 0.32);
        stroke(points, light, 0.009, 0.78);
        stroke(points, "#fff5ce", 0.003, 0.94);
        g.restore();
      }
      for (let i = 0; i < 40; i++) {
        const d = (noise(i) - ((t * 0.41) % 1) + 1) % 1,
          x = (i % 2 ? 1 : -1) * (0.49 + noise(i + 9) * 0.69 + 0.18 * Math.sin(t * 6 + i));
        glow(x, d * 2 - 1, 0.05, 0.18 + noise(i) * 0.36, i % 3 ? ink : light, d * 0.76, Math.sin(i + t) * 0.36);
      }
    }
    if (r === 5) {
      for (const side of [-1, 1]) {
        g.save();
        g.scale(side, 1);
        for (let i = 0; i < 18; i++) {
          const a = 0.27 + i * 0.082 + Math.sin(t * 2) * 0.08;
          const x = 0.35 + Math.sin(a + 1.15) * 1.2,
            y = 0.14 - Math.cos(a) * 1.56;
          const f = x + 0.63 + i * 0.015;
          const c = rainbow[Math.floor(i / 3) % 7];
          stroke([0.32, 0.56, x, y, f, y - 0.34], c, 0.008, 0.57);
          glow(x, y, 0.34, 0.029, c, 0.4, -0.54);
        }
        g.restore();
      }
      for (let i = 0; i < 14; i++) {
        const a = t * 0.22 + (i * tau) / 14;
        glow(Math.cos(a) * 0.97, Math.sin(a) * 0.97, 1.53, 0.17, rainbow[i % 7], 0.54, a);
        ellipse(0, 0, 1.24, 0.74 + Math.sin(t + i) * 0.14, rainbow[i % 7], 0.003, 0.39, a);
      }
    }
  }
  function fractures(t: number, p: number) {
    for (let i = 0; i < 19; i++) {
      const a = noise(i) * 0.27 + (i * tau) / 19;
      const points = [0, 0];
      g.save();
      g.rotate(a);
      for (let j = 1; j <= 10; j++) {
        const x = j * 0.34 * ease(p * 3),
          y = (noise(i * 63 + j) - 0.5) * 0.25;
        points.push(x, y);
        if (j % 3 === 0) stroke([x, y, x + 0.16, y - 0.12, x + 0.4, y - 0.19], light, 0.004, 1 - p);
      }
      stroke(points, "#f1ffff", 0.009, 1 - p);
      stroke(points, rainbow[i % 7], 0.024, (1 - p) * 0.33);
      g.restore();
    }
  }
  function draw(t: number, k: number, b: number, settled = false) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#060510";
    g.fillRect(0, 0, w, h);
    g.translate(w / 2, h * 0.484);
    g.scale(u, u);
    g.globalCompositeOperation = "lighter";
    const shade = k < 0.3 ? "#9474ff" : ink;
    glow(0, -0.18, 3.8, 2.6, shade, 0.64);
    glow(0, -1.9, 1.8, 3.1, light, 0.16);
    gallery(t, k, shade);
    const hit = Math.sin(clamp(b) * Math.PI);
    if (k > 0.21) sigil(t, k, b);
    glow(0, 0, 1.48 + k * 0.3, 1.7, shade, 0.38 + 0.39 * k);
    if (r === 5 && b > 0 && b < 1) fractures(t, b);
    // Éclats de verre et poussière en profondeur
    if (r >= 3) {
      const n = innerWidth < 700 ? 92 : 208;
      for (let i = 0; i < n; i++) {
        const x = (noise(i + 11) - 0.5) * 5.7,
          y = 1.6 - ((noise(i + 83) + t * (0.13 + 0.34 * noise(i))) % 1) * 3.2;
        const z = noise(i + 2),
          c = spectrum(i);
        stroke([x, y, x + z * 0.017, y - 0.014 - z * z * 0.09], c, z * 0.008 + 0.002, (1 - y * 0.26) * 0.65);
      }
    }
    const amount = innerWidth < 700 ? 94 : 176;
    for (let i = 0; i < amount; i++) {
      const a = i * 2.39996 + t * 0.034,
        seed = noise(i),
        z = noise(i + 62);
      const d = 0.27 + seed * 2.85 + b * (0.24 + z * 0.55);
      const x = Math.cos(a) * d * 1.22,
        y = Math.sin(a) * d - ((t * 0.058) % 1);
      const c = spectrum(i),
        p = 0.38 + 0.32 * Math.sin(i + t * 2.6);
      if (i % 13 === 0) star(x, y, 0.027 + z * 0.026, c, p);
      else if (i % 4 === 0 && r > 1) {
        g.save();
        g.translate(x, y);
        g.rotate(a + t * (0.3 + z) + b * 2);
        const size = (0.018 + z * z * 0.14) * (r === 5 ? 1.6 : 0.66);
        g.scale(0.19 + 0.81 * Math.abs(Math.sin(t + i)), 1);
        g.beginPath();
        g.moveTo(-size, 0);
        g.lineTo(size * 0.5, -size * 0.33);
        g.lineTo(size * 0.9, size * 0.35);
        g.closePath();
        g.globalAlpha = 0.34;
        g.fillStyle = c;
        g.fill();
        g.globalAlpha = 0.75;
        g.strokeStyle = light;
        g.lineWidth = 0.004;
        g.stroke();
        g.restore();
      } else {
        g.globalAlpha = p;
        g.fillStyle = i % 3 ? light : "#ffffff";
        g.fillRect(x, y, 0.004 + z * 0.011, 0.004 + z * 0.011);
        g.globalAlpha = 1;
      }
    }
    if (!settled && hit > 0) {
      for (let i = 0; i < 84; i++) {
        const a = i * 2.4,
          d = (0.16 + noise(i) * 3.2) * ease(b),
          x = Math.cos(a) * d,
          y = Math.sin(a) * d;
        stroke([x * (1 - hit * 0.3), y * (1 - hit * 0.3), x, y], spectrum(i), 0.004 + 0.009 * noise(i), hit);
      }
      glow(0, 0, 4, 0.075, "#fff7e6", hit);
      glow(0, 0, 2.4, 1.55, light, hit);
      ellipse(0, 0, 0.3 + ease(b) * 2.1, 0.3 + ease(b) * 2.1, light, 0.014, hit * 0.63);
    }
    if (k < 0.29) {
      const cross = 1 - ease(k / 0.29);
      glow(0, 0, 3, 0.12, ivory, cross * 0.94);
      glow(0, 0, 2.1, 2.2, moon, cross * 0.76);
    }
    if (!settled && k > 0.08 && b < 0.58) {
      const x = -0.77 + ease((k - 0.08) / 0.47) * 1.54;
      glow(0, -0.52, 1.65, 0.042, light, 1 - b);
      star(x, -0.52, 0.185, light, 1 - b);
    }
    g.globalCompositeOperation = "source-over";
  }
  // Avant la révélation, toute la scène utilise la même palette.
  const ivory = "#ffebc1",
    mist = "#a997ed",
    moon = "#abbaff";
  function gate(x: number, y: number, scale: number, opening: number, bolts: number) {
    g.save();
    g.translate(x, y);
    g.scale(scale, scale);
    glow(0, -0.8, 1.7, 1.9, mist, 0.44);
    for (const dir of [-1, 1]) {
      g.save();
      g.scale(dir, 1);
      for (let i = 0; i < 4; i++) {
        const a = 0.87 + i * 0.081;
        stroke([a, 1.14, a, -0.74, a - 0.22, -1.13, 0, -1.55 - i * 0.09], i === 0 ? ivory : mist, 0.008, 0.94 - i * 0.18);
        stroke([a, 1.14, a + 0.09, 1.21, 2.1, 1.21], moon, 0.012, 0.39);
      }
      g.translate(opening * 1.52, 0);
      g.beginPath();
      g.moveTo(0, -1.55);
      g.lineTo(0.65, -1.13);
      g.lineTo(0.87, -0.74);
      g.lineTo(0.87, 1.14);
      g.lineTo(0, 1.14);
      g.fillStyle = "#100e23";
      g.globalAlpha = 0.88;
      g.fill();
      g.globalAlpha = 1;
      stroke([0, -1.55, 0.65, -1.13, 0.87, -0.74, 0.87, 1.14, 0, 1.14, 0, -1.55], mist, 0.009, 0.86);
      for (let j = 1; j <= 6; j++) {
        const u = j * 0.097;
        stroke([u, 1.08, u, -1.48 + u * 0.72], mist, 0.006, j === 1 ? 0.83 : 0.28);
      }
      for (let q = 0; q < 5; q++) {
        const a = 0.64 - q * 0.32;
        stroke([0.04, a, 0.54, a - 0.31, 0.84, a - 0.31], ivory, 0.008, 0.4);
      }
      if (bolts > 0) {
        for (const q of [-1, 1]) {
          const b = 0.58 * q;
          stroke([1.54, b, 1.45 - bolts * 0.96, b], ivory, 0.094, bolts);
          stroke([1.54, b, 1.45 - bolts * 0.96, b], mist, 0.062, bolts);
          star(1.45 - bolts * 0.96, b, 0.12, ivory, bolts);
        }
      }
      g.restore();
    }
    glow(0, -0.07, opening * 0.91 + 0.026, 2.25, ivory, 0.42 + opening * 0.6);
    g.restore();
  }
  function intro(elapsed: number, length: number, route: OpeningRoute) {
    const t = elapsed * 0.001,
      span = length * 0.001;
    const start = ease(t / 0.72),
      falseRise = Math.sin(Math.PI * clamp((t - 0.69) / 0.76)) ** 2;
    const jam = clamp((t - 1.28) / 0.18) * (1 - ease((t - 1.86) / 0.37));
    const p = clamp((t - 1.91) / (span - 1.91)),
      out = ease((t - span + 0.42) / 0.42);
    let travel = (span - 1.91) * 1.84 * p;
    let lock = 0,
      mode = "",
      turn = 0;
    if (route === "stairs") {
      // Le palier recule, puis repart deux fois plus vite.
      if (p > 0.31 && p < 0.65) {
        const q = (p - 0.31) / 0.34;
        travel -= Math.sin(q * Math.PI) * ((span - 1.91) * 0.31);
        lock = Math.sin(q * Math.PI) ** 2;
        mode = "Contrepoids";
      }
    }
    if (route === "mirror") {
      // Les deux galeries se décalent, un passage central se reforme.
      turn = Math.sin(Math.PI * clamp((p - 0.16) / 0.68)) ** 2;
      mode = "Galeries jumelles";
    }
    const rise = ease((t - 1.91) / 0.6),
      power = start * 0.12 + falseRise * 0.7 + rise * 0.37 + out * 0.58;
    const f = ((travel % 1) + 1) % 1;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#070619";
    g.fillRect(0, 0, w, h);
    g.translate(w / 2, h * 0.484);
    g.scale(u, u);
    g.globalCompositeOperation = "lighter";
    glow(0, 0.15, 3.8, 3.6, mist, 0.31 + power * 0.33);
    glow(0, -1.5, 1.03, 1.99, moon, 0.51);
    gallery(t, 0, moon);
    g.save();
    g.rotate(turn * 0.31);
    if (rise > 0) {
      for (let i = 0; i < 5; i++) {
        const z = (i + f) / 5,
          sz = 0.32 + z * z * 2.85;
        const y = (z - 0.62) * 2.5;
        for (const sign of [-1, 1]) {
          const x = sign * sz;
          stroke([x * 2.6, y + 0.37, x * 1.5, y + 0.37, x * 1.34, y + 0.09, x, y + 0.09, x, y - 0.66], i % 2 ? ivory : mist, 0.016 * z, rise * 0.52);
          glow(x, y + 0.09, 0.81, 0.032, moon, z * 0.52 * rise);
          for (let n = 0; n < 3; n++) stroke([x * (1.12 + n * 0.18), y - 0.07, x * (1.12 + n * 0.18), y - 0.29], ivory, 0.036 * z, z * 0.5 * rise);
        }
        ellipse(0, y + 0.34, sz * 1.1, 0.19 * sz, moon, 0.009, z * 0.46 * rise);
      }
    }
    g.restore();
    g.globalCompositeOperation = "source-over";
    const aperture = 0.29 * falseRise + rise * 0.86 * (1 - lock) + out;
    if (turn > 0.01) {
      for (const sign of [-1, 1]) gate(sign * turn * 1.47, turn * -0.12, 1 - turn * 0.4, 0.26 + aperture * 0.34, 0);
    } else gate(0, 0, 1 + out * 0.36, aperture, Math.max(jam, lock));
    g.globalCompositeOperation = "lighter";
    if (lock > 0 || turn > 0) {
      for (let i = 0; i < 3; i++) ellipse(0, 0, 1.04 + i * 0.08, 0.31 + i * 0.17, ivory, 0.011, turn + lock, t * 1.6 + i);
    }
    for (let i = 0; i < 64; i++) {
      const x = (noise(i) - 0.5) * 5.6,
        y = ((noise(i + 9) * 3.8 + travel * 0.88 + t * 0.18) % 3.8) - 1.9;
      const tail = 0.009 + 0.22 * rise * noise(i + 52);
      stroke([x, y, x, y - tail], i % 3 ? moon : ivory, 0.004 + 0.008 * noise(i + 5), 0.44);
      if (i % 11 === 0) star(x, y, 0.04, ivory, 0.89);
    }
    for (let j = 0; j < 3; j++) {
      const d = 1.23 - jam * 0.14 + j * 0.047 + falseRise * 0.24;
      ellipse(0, 0, d, d, ivory, 0.004, (1 - out) * (0.27 + jam * 0.37));
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * tau + t * 0.29,
        d = 1.28 - jam * 0.14 + falseRise * 0.24;
      star(Math.cos(a) * d, Math.sin(a) * d, 0.021 + power * 0.051, ivory, 1 - out);
    }
    glow(0, 0, 3, 0.12, ivory, falseRise * 0.85 + jam * 0.35 + out * 0.94);
    glow(0, 0, 2.1, 2.2, moon, out * 0.76);
    g.globalCompositeOperation = "source-over";
    // Second verrou des longues ascensions, puis l'observatoire.
    const trial = span > 8 ? Math.sin(Math.PI * clamp((t - (span > 10 ? 5.8 : 5.25)) / 2.15)) ** 2 : 0;
    const peak = span > 10 ? Math.sin(Math.PI * clamp((t - 8.04) / 2.86)) ** 2 : 0;
    if (trial > 0) {
      for (let i = 0; i < 8; i++) {
        const a = (i * tau) / 8 + (route === "stairs" ? t * 0.74 : -t * 0.49);
        g.save();
        g.rotate(a);
        const z = 1.94 - trial * 1.1;
        if (route === "stairs") {
          stroke([z + 0.35, -0.18, z, 0, z + 0.35, 0.18, z + 0.5, 0, z + 0.35, -0.18], ivory, 0.014, trial);
          stroke([z + 0.5, 0, 3.8, 0], moon, 0.012, trial);
        } else {
          stroke([z - 0.05, -0.21, z + 0.12, -0.07, z, 0.06, z + 0.13, 0.19, z + 0.34, 0.06], moon, 0.017, trial);
          stroke([z, 0.06, z + 0.35, -0.21, z + 0.53, -0.17, z + 0.86, -0.56], ivory, 0.007, trial);
        }
        star(z, 0, 0.12, ivory, trial);
        g.restore();
      }
    }
    if (peak > 0) {
      for (let j = 0; j < 5; j++) {
        const z = (t * 0.74 + j * 0.2) % 1,
          d = 0.14 + 3.1 * z * z;
        g.save();
        g.rotate((route === "stairs" ? 1 : -1) * t * 0.25 + z);
        if (route === "stairs") {
          ellipse(0, 0, d, d, ivory, 0.011, peak * (1 - z));
          for (let i = 0; i < 8; i++) {
            g.rotate(tau / 8);
            stroke([d, 0, d * 1.4, 0.15, d * 1.63, 0.18], moon, 0.018, peak * (1 - z));
          }
        } else {
          stroke([-d, 0, 0, d, d, 0, 0, -d, -d, 0], ivory, 0.011, peak);
          star(0, -d, 0.14, moon, peak);
          star(0, d, 0.14, moon, peak);
        }
        g.restore();
      }
      glow(0, 0, 2.4, 0.2, ivory, peak);
    }
    const label =
      peak > 0.35
        ? "Observatoire"
        : trial > 0.44
          ? route === "stairs"
            ? "Le verrou"
            : "La faille"
          : t < 0.69
            ? "Le seuil"
            : t < 1.38
              ? "Passage ouvert"
              : t < 1.91
                ? "Passage bloqué"
                : lock > 0.45 || turn > 0.54
                  ? mode
                  : "Étage " + String(1 + Math.max(0, Math.floor(travel))).padStart(2, "0");
    return { label, lock, turn, out, rise };
  }
  function summit(t: number, p: number) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#020108";
    g.fillRect(0, 0, w, h);
    g.translate(w / 2, h * 0.484);
    g.scale(u, u);
    g.globalCompositeOperation = "lighter";
    const dawn = ease(p / 0.45),
      rise = ease((p - 0.2) / 0.55),
      flash = ease((p - 0.82) / 0.18),
      peak = 0.45 - rise * 0.55;
    // Aurore : sept rubans qui se lèvent derrière la montagne.
    for (let i = 0; i < 7; i++) {
      const points: number[] = [];
      for (let x = -3.2; x <= 3.21; x += 0.4) points.push(x, -0.35 - i * 0.16 + Math.sin(x * 1.3 + t * 1.4 + i) * 0.14 + (1 - dawn) * 1.4);
      stroke(points, rainbow[i], 0.07, 0.2 * dawn);
      stroke(points, rainbow[i], 0.012, 0.65 * dawn);
    }
    // Poussière d'étoiles qui converge vers la cime.
    for (let i = 0; i < 90; i++) {
      const a = noise(i) * tau,
        d = (1 - ((noise(i + 9) + t * 0.22) % 1)) * 2.8;
      star(Math.cos(a) * d, peak - 0.5 + Math.sin(a) * d * 0.7, 0.012 + noise(i + 3) * 0.02, rainbow[i % 7], dawn * 0.8);
    }
    // La cime, noire, découpée sur la lueur.
    g.globalCompositeOperation = "source-over";
    g.beginPath();
    const ridge = [-3.4, 6, -1.7, 0.85, -1.1, 1.05, -0.45, peak + 0.38, 0, peak, 0.35, peak + 0.42, 0.95, 0.78, 1.5, 0.62, 3.4, 6];
    for (let i = 0; i < ridge.length; i += 2) g.lineTo(ridge[i], ridge[i + 1]);
    g.fillStyle = "#05030f";
    g.fill();
    g.globalCompositeOperation = "lighter";
    stroke(ridge, "#d9ccff", 0.011, 0.7 * dawn);
    if (rise > 0) {
      const top = peak - 0.5;
      glow(0, top, 1.9 * rise, 0.05, "#fff8e8", rise);
      glow(0, top, 0.05, 2.4 * rise, "#fff8e8", rise * 0.8);
      glow(0, top, 0.9, 0.9, "#c68fff", rise * 0.75);
      star(0, top, 0.09 + 0.2 * rise, "#ffffff", rise);
      for (let i = 0; i < 3; i++) {
        const q = (t * 0.55 + i / 3) % 1;
        ellipse(0, top, q * 2.6, q * 2.6, rainbow[(i * 2) % 7], 0.012, rise * (1 - q) * 0.8);
      }
    }
    if (flash > 0) glow(0, peak - 0.5, 4.6 * flash, 4.6 * flash, "#fff4ff", flash);
    g.globalCompositeOperation = "source-over";
  }
  return { draw, resize, intro, summit };
}
