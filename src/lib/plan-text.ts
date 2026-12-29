/** How the model page prints plan and API money. */
export const usd = (v: number) => `$${v >= 100 ? Math.round(v) : v >= 0.01 ? v.toFixed(2) : v.toPrecision(2)}`;
export const fee = (v?: number) => (v == null ? "" : v === 0 ? "free" : `$${Number.isInteger(v) ? v : v.toFixed(2)}`);
/** How much more API use a plan's fee buys: its price per token is `ratio` of the API's. */
export const multiple = (ratio: number) => {
  const m = 1 / ratio;
  return `${m >= 10 ? Math.round(m) : m.toFixed(1)}x`;
};
