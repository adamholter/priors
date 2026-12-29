/**
 * The Pareto frontier as a landscape. The floor is a budget on the two floor measures (0 at the better end of each), and the height
 * at any spot is the best up value any model reaches inside that budget. Every terrace belongs to one frontier model, which stands
 * at its near corner. Orthographic camera math lives here too, so the WebGL surface and the SVG names on top agree to the pixel.
 */
import { ACROSS, DEPTH, UP, type Datum } from "@/lib/three-d";

export const S = 10,
  HIGH = 5.4;
export type V3 = [number, number, number];
export const worldX = (bx: number) => (bx - 0.5) * S;
export const worldZ = (bz: number) => (0.5 - bz) * S;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const floorOf = (p: Datum) => ({ bx: clamp(1 - p.good[ACROSS]), bz: clamp(1 - p.good[DEPTH]) });
export const pinOf = (p: Datum): V3 => {
  const f = floorOf(p);
  return [worldX(f.bx), clamp(p.good[UP]) * HIGH, worldZ(f.bz)];
};

export interface Cell {
  i: number;
  j: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  h: number;
  owner: Datum;
}
export interface Terrain {
  cutsX: number[];
  cutsZ: number[];
  grid: (Cell | undefined)[][];
  cells: Cell[];
}

export function buildTerrain(points: Datum[]): Terrain {
  const front = points.filter((p) => p.frontier).map((p) => ({ p, ...floorOf(p), h: clamp(p.good[UP]) }));
  const cuts = (v: number[]) => [...new Set([...v.map((x) => +x.toFixed(6)), 1])].sort((a, b) => a - b);
  const cutsX = cuts(front.map((f) => f.bx)),
    cutsZ = cuts(front.map((f) => f.bz));
  const grid: (Cell | undefined)[][] = [],
    cells: Cell[] = [];
  for (let i = 0; i < cutsX.length - 1; i++) {
    grid.push([]);
    for (let j = 0; j < cutsZ.length - 1; j++) {
      let best: (typeof front)[number] | undefined;
      for (const f of front)
        if (
          f.bx <= cutsX[i] + 1e-5 &&
          f.bz <= cutsZ[j] + 1e-5 &&
          (!best || f.h > best.h || (f.h === best.h && f.p.gap < best.p.gap))
        )
          best = f;
      const cell = best && {
        i,
        j,
        x0: cutsX[i],
        x1: cutsX[i + 1],
        z0: cutsZ[j],
        z1: cutsZ[j + 1],
        h: best.h,
        owner: best.p,
      };
      grid[i].push(cell);
      if (cell) cells.push(cell);
    }
  }
  return { cutsX, cutsZ, grid, cells };
}

/** The terrace under a budget: the best model that fits within it. */
export function cellAt(t: Terrain, bx: number, bz: number): Cell | undefined {
  const find = (cuts: number[], v: number) => {
    for (let i = cuts.length - 2; i >= 0; i--) if (v >= cuts[i] - 1e-6) return i;
    return -1;
  };
  const i = find(t.cutsX, bx),
    j = find(t.cutsZ, bz);
  return i < 0 || j < 0 ? undefined : t.grid[i][j];
}

/** Camera angles in degrees: `az` turns about the up axis, `el` looks down (90 = a flat map). */
export interface Cam {
  az: number;
  el: number;
  zoom: number;
}
export const HOME: Cam = { az: -45, el: 33, zoom: 1 };
export const MAP: Cam = { az: 0, el: 90, zoom: 1 };
export const mapness = (el: number) => {
  const k = clamp((el - 58) / 30);
  return k * k * (3 - 2 * k);
};

export interface Lens {
  d: V3;
  r: V3;
  u: V3;
  uc: number;
  vc: number;
  zx: number;
  zy: number;
  cx: number;
  cy: number;
}
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export interface Pad {
  l: number;
  r: number;
  t: number;
  b: number;
}

export function lens(cam: Cam, w: number, h: number, pad: Pad): Lens {
  const az = (cam.az * Math.PI) / 180,
    el = (cam.el * Math.PI) / 180;
  const d: V3 = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)],
    r: V3 = [Math.cos(az), 0, -Math.sin(az)];
  const u: V3 = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]];
  const flat = mapness(cam.el),
    tall = HIGH * (1 - flat);
  const box: V3[] = [];
  for (const x of [-S / 2, S / 2]) for (const z of [-S / 2, S / 2]) box.push([x, 0, z]);
  box.push([-S / 2, tall, -S / 2], [S / 2, tall, -S / 2], [S / 2, tall, S / 2]);
  const us = box.map((p) => dot(p, r)),
    vs = box.map((p) => dot(p, u));
  const du = Math.max(...us) - Math.min(...us),
    dv = Math.max(...vs) - Math.min(...vs);
  const aw = Math.max(80, w - pad.l - pad.r),
    ah = Math.max(80, h - pad.t - pad.b);
  let zx = aw / du,
    zy = ah / dv;
  // A little stretch is allowed so a wide or tall window is used; past that the shape would lie.
  const most = 1.3 + 0.2 * flat;
  zx = Math.min(zx, zy * most);
  zy = Math.min(zy, zx * (w < h ? 1.45 : most));
  return {
    d,
    r,
    u,
    uc: (Math.max(...us) + Math.min(...us)) / 2,
    vc: (Math.max(...vs) + Math.min(...vs)) / 2,
    zx: zx * cam.zoom,
    zy: zy * cam.zoom,
    cx: pad.l + aw / 2,
    cy: pad.t + ah / 2,
  };
}
export const project = (l: Lens, p: V3): [number, number] => [
  l.cx + (dot(p, l.r) - l.uc) * l.zx,
  l.cy - (dot(p, l.u) - l.vc) * l.zy,
];
export const depthOf = (l: Lens, p: V3) => dot(p, l.d);

/** What lies under a screen point: the first terrace wall or top the eye meets, or the bare floor. */
export function rayHit(
  t: Terrain,
  l: Lens,
  sx: number,
  sy: number,
): { bx: number; bz: number; at: V3; cell?: Cell } | undefined {
  const uu = (sx - l.cx) / l.zx + l.uc,
    vv = -(sy - l.cy) / l.zy + l.vc;
  const o: V3 = [0, 1, 2].map((k) => l.r[k] * uu + l.u[k] * vv + l.d[k] * 60) as V3,
    dir: V3 = [-l.d[0], -l.d[1], -l.d[2]];
  let best: { t: number; cell?: Cell } | undefined;
  for (const c of t.cells) {
    const lo: V3 = [worldX(c.x0), 0, worldZ(c.z1)],
      hi: V3 = [worldX(c.x1), c.h * HIGH, worldZ(c.z0)];
    let near = -Infinity,
      far = Infinity;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(dir[k]) < 1e-9) {
        if (o[k] < lo[k] || o[k] > hi[k]) {
          far = -Infinity;
          break;
        }
        continue;
      }
      const a = (lo[k] - o[k]) / dir[k],
        b = (hi[k] - o[k]) / dir[k];
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    if (near <= far && near > 0 && (!best || near < best.t)) best = { t: near, cell: c };
  }
  if (dir[1] < -1e-6) {
    const k = -o[1] / dir[1],
      x = o[0] + dir[0] * k,
      z = o[2] + dir[2] * k;
    if (Math.abs(x) <= S / 2 && Math.abs(z) <= S / 2 && (!best || k < best.t - 1e-4)) best = { t: k, cell: undefined };
  }
  if (!best) return undefined;
  const at: V3 = [o[0] + dir[0] * best.t, o[1] + dir[1] * best.t, o[2] + dir[2] * best.t];
  const bx = clamp(at[0] / S + 0.5),
    bz = clamp(0.5 - at[2] / S),
    c = best.cell;
  // A hit on a wall sits on a cell edge: read the budget just inside the terrace that was hit.
  return {
    at,
    cell: c,
    bx: c ? clamp(bx, c.x0 + 1e-4, c.x1 - 1e-4) : bx,
    bz: c ? clamp(bz, c.z0 + 1e-4, c.z1 - 1e-4) : bz,
  };
}
