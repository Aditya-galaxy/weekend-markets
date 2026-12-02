// Fair odds for "opens above Friday's close", from Monday Open's forecast.
//
// The pm-AMM prices YES as Φ(Z / σ√(T−t)): the outcome is a score that random-walks and is checked against zero
// at a deadline. Here the score is the stock's gap, open/close − 1. Monday Open gives its expected value μ (the
// token's or coin's move since the close). What is left uncertain:
//   - the forecast's own error on past weekends (residual variance), and
//   - the part of the weekend that hasn't happened yet (share of the typical weekend move still to come).
// P(YES) = Φ(μ / √(σ_res² + f·σ_move²)), clamped to the program's 1%..99%.

import type { Call } from "./data";

export function normCdf(z: number): number {
  // Abramowitz-Stegun 26.2.17, |error| < 7.5e-8
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp((-z * z) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}

const meanSq = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b * b, 0) / xs.length : 0);

export type Spread = { resVar: number; moveVar: number; n: number };

/** Per-stock error and move variance, shrunk toward the pooled values (k pseudo-weekends) so 3 weekends don't decide alone. */
export function spreads(callsByTicker: Map<string, Call[]>, k = 5): Map<string, Spread> {
  const all = [...callsByTicker.values()].flat();
  const poolRes = meanSq(all.map((c) => c.actual - c.forecast)) || 0.02 ** 2;
  const poolMove = meanSq(all.map((c) => c.forecast)) || 0.02 ** 2;
  const out = new Map<string, Spread>();
  for (const [t, cs] of callsByTicker) {
    const n = cs.length;
    out.set(t, {
      n,
      resVar: (n * meanSq(cs.map((c) => c.actual - c.forecast)) + k * poolRes) / (n + k),
      moveVar: (n * meanSq(cs.map((c) => c.forecast)) + k * poolMove) / (n + k),
    });
  }
  out.set("*", { n: 0, resVar: poolRes, moveVar: poolMove });
  return out;
}

/** Probability the stock opens above its close. `stillToCome` is the share of the weekend's information window left (1 at Friday's close, 0 after Sunday 8pm ET). */
export function fairProb(move: number, s: Spread, stillToCome: number): number {
  const sd = Math.sqrt(s.resVar + Math.min(Math.max(stillToCome, 0), 1) * s.moveVar);
  return Math.min(0.99, Math.max(0.01, normCdf(move / sd)));
}

export const toBps = (p: number) => Math.round(Math.min(0.99, Math.max(0.01, p)) * 10_000);

/** Brier score: mean squared error of probabilities against 0/1 outcomes. 0 is perfect, 0.25 is a coin flip. */
export const brier = (ps: { p: number; yes: boolean }[]) =>
  ps.length ? ps.reduce((a, { p, yes }) => a + (p - (yes ? 1 : 0)) ** 2, 0) / ps.length : null;
