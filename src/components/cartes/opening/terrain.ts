/**
 * Relief de l'acte du Sommet, calculé à la main (aucune image) : des cartes d'altitude, éclairées une fois pour la nuit
 * et une fois pour l'aube, puis projetées colonne par colonne de l'avant vers le fond. Fonctions pures : des tableaux, pas de canvas.
 */
const clamp = (x: number) => Math.max(0, Math.min(x, 1));
const smooth = (x: number) => x * x * (3 - 2 * x);

function hash(x: number, y: number) {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    fx = smooth(x - ix),
    fy = smooth(y - iy);
  const a = hash(ix, iy),
    b = hash(ix + 1, iy),
    c = hash(ix, iy + 1),
    d = hash(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
}
/** Bruit « en arêtes » : les crêtes sont vives, les creux larges. De 0 à 1 environ. */
function ridged(x: number, y: number, octaves: number) {
  let sum = 0,
    amp = 0.5,
    weight = 1;
  for (let i = 0; i < octaves; i++) {
    const v = (1 - Math.abs(noise(x, y) * 2 - 1)) ** 2 * weight;
    weight = clamp(v * 1.8);
    sum += v * amp;
    amp *= 0.5;
    x = x * 2.03 + 11.7;
    y = y * 2.03 + 5.3;
  }
  return sum;
}

export interface Land {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  cell: number;
  height: (x: number, z: number) => number;
}

/** Une pyramide à trois arêtes : la face de gauche prend le soleil, celle de droite reste dans l'ombre. */
function pyramid(x: number, z: number, cx: number, cz: number, top: number, radius: number, turn: number, sharp: number) {
  const dx = x - cx,
    dz = (z - cz) * 1.1;
  const r = Math.hypot(dx, dz);
  const face = Math.abs(Math.sin(1.5 * Math.atan2(dz, dx) + turn));
  return top * clamp(1 - (r * (0.7 + 0.55 * face ** 0.7)) / radius) ** sharp;
}

export const SUMMIT_TOP = { x: 0, z: 10 };

export const MAIN: Land = {
  x0: -7.5,
  x1: 7.5,
  z0: 6,
  z1: 14.6,
  cell: 0.032,
  height(x, z) {
    // Déformation nulle à la cime : elle reste au centre, et reste le point le plus haut.
    const away = clamp(Math.hypot(x, z - 10) / 1.2);
    const wx = x + (noise(x * 0.9, z * 0.9) - 0.5) * 0.7 * away,
      wz = z + (noise(x * 0.9 + 40, z * 0.9) - 0.5) * 0.7 * away;
    const main = pyramid(wx, wz, 0, 10, 4.3, 4.9, 1.875, 1.42);
    const h = Math.max(main, pyramid(wx, wz, -3.3, 9.3, 2.05, 2.7, 0.4, 1.25), pyramid(wx, wz, 3.4, 11.1, 2.75, 3.5, 2.9, 1.3));
    // Couloirs qui descendent de la cime, puis rochers.
    const flute = ridged(Math.atan2(wz - 10, wx) * 5.5 + noise(x * 3, z * 3) * 0.8, Math.hypot(wx, wz - 10) * 0.7, 3);
    const rock = ridged(wx * 1.35 + 3, wz * 1.35, 6) - 0.42;
    // Le pied s'efface vers l'avant : sans cela la carte d'altitude se termine en falaise.
    const foot = smooth(clamp((z - MAIN.z0) / 2.2));
    return (h + (rock * 0.55 + (flute - 0.45) * 0.22) * Math.min(h, 1.5) * (0.04 + 0.96 * away)) * foot;
  },
};

export const FAR: Land = {
  x0: -28,
  x1: 28,
  z0: 16,
  z1: 34,
  cell: 0.15,
  height(x, z) {
    const range = Math.max(0, 1 - Math.abs(z - 24) / 8);
    return (0.4 + ridged(x * 0.17 + 9, z * 0.17, 6) * 4.6) * smooth(range) * (0.75 + 0.25 * clamp(Math.abs(x) / 9));
  },
};

type Rgb = readonly [number, number, number];
export interface Lit {
  land: Land;
  cols: number;
  rows: number;
  height: Float32Array;
  night: Float32Array;
  dawn: Float32Array;
}

const unit = (x: number, y: number, z: number): Rgb => {
  const n = Math.hypot(x, y, z);
  return [x / n, y / n, z / n];
};
/** Soleil levant à gauche, un peu de face ; lune à droite. */
const SUN = unit(-0.82, 0.4, -0.42);
const MOON = unit(0.6, 0.62, -0.5);

/** Couleurs de chaque case. `haze` : brume d'air ajoutée aux plans lointains. */
export function light(land: Land, haze = 0): Lit {
  const cols = Math.round((land.x1 - land.x0) / land.cell) + 1,
    rows = Math.round((land.z1 - land.z0) / land.cell) + 1;
  const height = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) height[j * cols + i] = land.height(land.x0 + i * land.cell, land.z0 + j * land.cell);

  // Ombres portées en un seul balayage depuis le soleil.
  const shade = new Float32Array(cols * rows);
  const slide = SUN[2] / SUN[0],
    drop = (SUN[1] / Math.abs(SUN[0])) * land.cell;
  for (let i = 1; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const from = Math.max(0, Math.min(rows - 1.001, j - slide));
      const a = Math.floor(from),
        f = from - a;
      const before = (a * cols) + i - 1;
      const above = shade[before] * (1 - f) + shade[before + cols] * f;
      const prior = height[before] * (1 - f) + height[before + cols] * f;
      shade[j * cols + i] = Math.max(above, prior) - drop;
    }

  const night = new Float32Array(cols * rows * 3),
    dawn = new Float32Array(cols * rows * 3);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i,
        h = height[k];
      const x = land.x0 + i * land.cell,
        z = land.z0 + j * land.cell;
      const gx = (height[j * cols + Math.min(cols - 1, i + 1)] - height[j * cols + Math.max(0, i - 1)]) / (2 * land.cell),
        gz = (height[Math.min(rows - 1, j + 1) * cols + i] - height[Math.max(0, j - 1) * cols + i]) / (2 * land.cell);
      const n = unit(-gx, 1, -gz);
      const shadow = clamp((shade[k] - h) * 9);
      const sun = clamp(n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2]) * (1 - shadow);
      const moon = clamp(n[0] * MOON[0] + n[1] * MOON[1] + n[2] * MOON[2]);
      const grain = noise(x * 17, z * 17);
      // La neige tient sur les replats et gagne avec l'altitude ; les parois raides restent en roche.
      const snow = smooth(clamp((n[1] - 0.37) * 3.2 + (h - 1.7) * 0.55 + (noise(x * 5, z * 5) - 0.5) * 2 + (grain - 0.5) * 0.7));
      const high = clamp((h - 0.8) / 3.2);
      const strata = 0.75 + 0.5 * noise(x * 4 + h * 2, h * 11);
      const fog = clamp((z - 9) / 34 + haze + 0.8 * Math.exp(-Math.max(h, 0) * 2.3));
      for (let c = 0; c < 3; c++) {
        const rockDawn = ([18, 15, 36][c] + sun * [146, 76, 62][c]) * strata;
        const snowDawn = [62, 82, 152][c] * (0.55 + 0.45 * n[1]) + sun * ([255, 156, 150][c] + ([255, 240, 214][c] - [255, 156, 150][c]) * high) * 1.25;
        const rockNight = ([8, 10, 27][c] + moon * [34, 40, 76][c]) * strata;
        const snowNight = [24, 33, 76][c] + moon * [112, 142, 208][c];
        const d = rockDawn + (snowDawn - rockDawn) * snow,
          m = rockNight + (snowNight - rockNight) * snow;
        dawn[k * 3 + c] = d + ([150, 100, 150][c] - d) * fog;
        night[k * 3 + c] = m + ([28, 34, 76][c] - m) * fog;
      }
    }
  return { land, cols, rows, height, night, dawn };
}

export interface View {
  w: number;
  h: number;
  focal: number;
  horizon: number;
  eye: number;
}

/** La cime tient dans la largeur d'un téléphone comme dans la hauteur d'un grand écran. */
export function summitView(w: number, h: number): View {
  const horizon = h * 0.7;
  const focal = Math.min(((horizon - h * 0.17) * SUMMIT_TOP.z) / 3.3, (w * SUMMIT_TOP.z) / 5);
  return { w, h, focal, horizon, eye: 1 };
}

export const screenY = (view: View, y: number, z: number) => view.horizon - ((y - view.eye) * view.focal) / z;

/** Projette un terrain éclairé en deux images RGBA (nuit et aube), transparentes au-dessus de la crête. */
export function project({ land, cols, rows, height, night, dawn }: Lit, view: View) {
  const { w, h, focal } = view;
  const out = { night: new Uint8ClampedArray(w * h * 4), dawn: new Uint8ClampedArray(w * h * 4) };
  for (let col = 0; col < w; col++) {
    const slope = (col + 0.5 - w / 2) / focal;
    let floor = h,
      edge = h;
    for (let z = land.z0; z < land.z1; z += land.cell * 0.7 * Math.max(1, z / 12)) {
      const gx = (slope * z - land.x0) / land.cell,
        gz = (z - land.z0) / land.cell;
      if (gx < 0 || gx >= cols - 1 || gz >= rows - 1) continue;
      const i = Math.floor(gx),
        j = Math.floor(gz),
        fx = gx - i,
        fz = gz - j,
        k = j * cols + i;
      const y = (height[k] * (1 - fx) + height[k + 1] * fx) * (1 - fz) + (height[k + cols] * (1 - fx) + height[k + cols + 1] * fx) * fz;
      if (y <= 0.02) continue;
      const sy = screenY(view, y, z);
      if (sy >= floor) continue;
      const top = Math.max(0, Math.ceil(sy));
      for (let row = top; row < floor; row++) {
        const at = (row * w + col) * 4;
        for (let c = 0; c < 3; c++) {
          const a = (k * 3) + c,
            b = a + cols * 3;
          out.night[at + c] = (night[a] * (1 - fx) + night[a + 3] * fx) * (1 - fz) + (night[b] * (1 - fx) + night[b + 3] * fx) * fz;
          out.dawn[at + c] = (dawn[a] * (1 - fx) + dawn[a + 3] * fx) * (1 - fz) + (dawn[b] * (1 - fx) + dawn[b + 3] * fx) * fz;
        }
        out.night[at + 3] = out.dawn[at + 3] = 255;
      }
      floor = top;
      edge = sy;
    }
    // Lisse la ligne de crête : le pixel juste au-dessus reçoit la part couverte.
    if (floor > 0 && floor < h) {
      const above = ((floor - 1) * w + col) * 4,
        below = (floor * w + col) * 4;
      for (const image of [out.night, out.dawn]) {
        for (let c = 0; c < 3; c++) image[above + c] = image[below + c];
        image[above + 3] = 255 * clamp(floor - edge);
      }
    }
  }
  return out;
}
