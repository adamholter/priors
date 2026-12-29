/**
 * Gradient search for lineup fits.
 *
 * Weights are a softmax over benchmark logits; each model's surrogate score is its weighted
 * mean over measured benchmarks (plus a per-model correction learned from the exact engine).
 * The loss is a smoothed, rank-weighted hinge on every pair in the lineup. A high temperature
 * early gives large, coarse steps while the order is far off; it anneals toward a sharp hinge.
 * Adam with minibatched pairs and early gradient noise keeps it stochastic across restarts.
 */

/** `present`: the cell has a value; `measured`: it counts toward the coverage floor (defaults to present). */
export type SgdColumn = { id: string; score: number[]; present: boolean[]; measured?: boolean[] };
export type SgdOptions = {
  floor: number;
  bonus?: number[];
  offsets?: number[];
  inits?: Record<string, number>[];
  seed?: number;
  steps?: number;
  restarts?: number;
  margin?: number;
};

const rng = (seed: number) => () =>
  ((seed = Math.imul(seed ^ (seed >>> 15), 1 | seed)),
  ((seed + Math.imul(seed ^ (seed >>> 7), 61 | seed)) ^ seed) >>> 0) / 4294967296;
const softplus = (x: number) => (x > 30 ? x : Math.log1p(Math.exp(x)));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

function softmax(theta: Float64Array, w = new Float64Array(theta.length)) {
  let max = -Infinity;
  for (let i = 0; i < theta.length; i++) max = Math.max(max, theta[i]);
  let sum = 0;
  for (let i = 0; i < theta.length; i++) {
    w[i] = Math.exp(theta[i] - max);
    sum += w[i];
  }
  for (let i = 0; i < w.length; i++) w[i] /= sum;
  return w;
}

/** One annealed Adam run from the given logits. Returns final normalized weights and the sharp loss. */
function descend(
  cols: SgdColumn[],
  n: number,
  theta: Float64Array,
  o: Required<Pick<SgdOptions, "floor" | "steps" | "margin">> & { bonus: number[]; offsets: number[] },
  rand: () => number,
) {
  const B = cols.length,
    m1 = new Float64Array(B),
    m2 = new Float64Array(B);
  const pairs: [number, number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([i, j, (j === i + 1 ? 2 : 1) / (i + 1)]);
  const pairTotal = pairs.reduce((s, p) => s + p[2], 0);
  const above = Int32Array.from(pairs, (p) => p[0]),
    below = Int32Array.from(pairs, (p) => p[1]),
    cost = Float64Array.from(pairs, (p) => p[2] / pairTotal);
  // The columns as flat arrays, benchmark by benchmark: these loops read them millions of times.
  const score = new Float64Array(B * n),
    present = new Float64Array(B * n),
    measured = new Float64Array(B * n);
  for (let b = 0, k = 0; b < B; b++) {
    const c = cols[b];
    for (let m = 0; m < n; m++, k++) {
      if (c.present[m]) {
        present[k] = 1;
        score[k] = c.score[m];
      }
      if ((c.measured ?? c.present)[m]) measured[k] = 1;
    }
  }
  const s = new Float64Array(n),
    num = new Float64Array(n),
    D = new Float64Array(n),
    M = new Float64Array(n),
    ds = new Float64Array(n),
    g = new Float64Array(B),
    w = new Float64Array(B);
  for (let step = 0; step < o.steps; step++) {
    const t = step / o.steps,
      tau = 6 * Math.pow(0.05, t),
      lr = 0.35 * (1 - 0.8 * t);
    softmax(theta, w);
    num.fill(0);
    D.fill(0);
    M.fill(0);
    for (let b = 0, k = 0; b < B; b++) {
      const x = w[b];
      for (let m = 0; m < n; m++, k++) {
        num[m] += x * score[k];
        D[m] += x * present[k];
        M[m] += x * measured[k];
      }
    }
    for (let m = 0; m < n; m++) s[m] = D[m] > 1e-12 ? num[m] / D[m] : 0;
    ds.fill(0);
    for (let p = 0; p < above.length; p++) {
      if (t < 0.6 && rand() < 0.35) continue;
      const i = above[p],
        j = below[p],
        gap = s[i] + o.offsets[i] - s[j] - o.offsets[j];
      const d = cost[p] * sigmoid((o.margin - gap) / tau);
      ds[i] -= d;
      ds[j] += d;
    }
    let mean = 0,
      short = false;
    for (let m = 0; m < n; m++) if (M[m] < o.floor) short = true;
    for (let b = 0; b < B; b++) {
      const k = b * n;
      let acc = 0;
      for (let m = 0; m < n; m++) if (present[k + m] && D[m] > 1e-12) acc += (ds[m] * (score[k + m] - s[m])) / D[m];
      // Coverage floor: each model's measured share must reach the floor.
      if (short) for (let m = 0; m < n; m++) if (M[m] < o.floor && measured[k + m]) acc -= 0.5;
      g[b] = acc + 0.004 / Math.sqrt(w[b] + 1e-4) - (o.bonus[b] ?? 0) * 1e-4;
      mean += w[b] * g[b];
    }
    const seen1 = 1 - Math.pow(0.9, step + 1),
      seen2 = 1 - Math.pow(0.999, step + 1);
    for (let b = 0; b < B; b++) {
      let grad = w[b] * (g[b] - mean) * B;
      if (t < 0.4) grad += (rand() - 0.5) * 0.02 * (1 - t / 0.4);
      m1[b] = 0.9 * m1[b] + 0.1 * grad;
      m2[b] = 0.999 * m2[b] + 0.001 * grad * grad;
      theta[b] -= (lr * (m1[b] / seen1)) / (Math.sqrt(m2[b] / seen2) + 1e-8);
    }
  }
  softmax(theta, w);
  let loss = 0;
  for (let m = 0; m < n; m++) {
    let num = 0,
      den = 0;
    for (let b = 0; b < B; b++)
      if (cols[b].present[m]) {
        num += w[b] * cols[b].score[m];
        den += w[b];
      }
    s[m] = den ? num / den + o.offsets[m] : -1e9;
  }
  for (const [i, j, c] of pairs) loss += c * softplus((o.margin - (s[i] - s[j])) / 0.3);
  return { w, loss };
}

/** Candidate mixes (full and sparsified) from several annealed restarts, best first. */
export function sgdCandidates(cols: SgdColumn[], n: number, opts: SgdOptions): Record<string, number>[] {
  const B = cols.length;
  if (!B || n < 2) return [];
  const o = {
    floor: opts.floor,
    steps: opts.steps ?? 260,
    margin: opts.margin ?? 1.5,
    bonus: opts.bonus ?? [],
    offsets: opts.offsets ?? new Array(n).fill(0),
  };
  const rand = rng((opts.seed ?? 1) * 2654435761 + 7);
  const starts: Float64Array[] = [];
  for (const init of opts.inits ?? []) {
    const th = new Float64Array(B);
    const max = Math.max(1e-9, ...Object.values(init));
    cols.forEach((c, b) => {
      th[b] = Math.log((init[c.id] ?? 0) / max + 0.02);
    });
    starts.push(th);
  }
  starts.push(new Float64Array(B));
  const restarts = Math.max(starts.length, opts.restarts ?? 6);
  while (starts.length < restarts) {
    const th = new Float64Array(B);
    for (let b = 0; b < B; b++) th[b] = rand() < 0.35 ? 1 + rand() * 2 : -2 * rand();
    starts.push(th);
  }
  const runs = starts.map((th) => descend(cols, n, th, o, rand)).sort((a, b) => a.loss - b.loss);
  const out: Record<string, number>[] = [],
    seen = new Set<string>();
  const push = (w: Float64Array, keep: number) => {
    const order = [...w.keys()]
      .sort((a, b) => w[b] - w[a])
      .filter((b) => w[b] > 0.01)
      .slice(0, keep);
    if (!order.length) return;
    const top = w[order[0]],
      mix = Object.fromEntries(order.map((b) => [cols[b].id, Math.max(0.1, Math.round((w[b] / top) * 1000) / 10)]));
    const key = JSON.stringify(mix);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(mix);
    }
  };
  for (const r of runs.slice(0, 3)) for (const k of [12, 8, 5, 3]) push(r.w, k);
  return out;
}
