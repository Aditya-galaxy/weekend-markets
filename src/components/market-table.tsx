"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useTrading } from "./trading";

export type StockInfo = { ticker: string; name: string; image: string | null; via: string; close: number | null; move: number | null; fair: number | null };

const pctP = (p: number | null) => (p === null ? "—" : `${Math.round(p * 100)}%`);
const signed = (v: number | null) => (v === null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(2)}%`);

/** Current time, ticking every `ms`; null on the server and first paint (avoids a hydration mismatch). */
function useNow(ms: number): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, ms);
    return () => (clearTimeout(first), clearInterval(id));
  }, [ms]);
  return now;
}

export function Countdown({ to }: { to: number }) {
  const now = useNow(1000);
  if (now === null) return <span className="num">—</span>;
  const s = Math.max(0, Math.floor((to - now) / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return <span className="num">{d > 0 ? `${d}d ` : ""}{h}h {String(m).padStart(2, "0")}m {String(sec).padStart(2, "0")}s</span>;
}

/** Bar showing the market's YES price with the model's fair price marked. */
function OddsBar({ market, model }: { market: number; model: number | null }) {
  return (
    <div className="relative h-2 w-28 overflow-hidden rounded-full bg-down/25" title={`Market ${pctP(market)}${model !== null ? ` · model ${pctP(model)}` : ""}`}>
      <div className="h-full bg-up" style={{ width: `${market * 100}%` }} />
      {model !== null && <div className="absolute top-0 h-full w-0.5 bg-ink" style={{ left: `calc(${model * 100}% - 1px)` }} />}
    </div>
  );
}

export function MarketTable({ stocks, only }: { stocks: StockInfo[]; only?: string }) {
  const { markets: all, positions, trade, claim, busy, amount, ready } = useTrading();
  const markets = only ? all.filter((m) => m.ticker === only) : all;
  const byTicker = new Map(stocks.map((s) => [s.ticker, s]));
  const now = (useNow(15_000) ?? 0) / 1000;
  const live = markets.filter((m) => !m.resolved && m.endTs > now);
  const settled = markets.filter((m) => m.resolved || m.endTs <= now).slice(0, 24);

  return (
    <>
      {live.length === 0 ? (
        <p className="rounded-lg border border-line bg-panel p-4 text-sm text-muted">No market is open right now. Markets open at Friday&apos;s close.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-panel">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-line">
                <th className="px-4 py-3 font-normal">Opens above…</th>
                <th className="px-4 py-3 text-right font-normal">Solana since close</th>
                <th className="px-4 py-3 text-right font-normal">Model</th>
                <th className="px-4 py-3 font-normal">Market (YES)</th>
                <th className="px-4 py-3 text-right font-normal">You hold</th>
                <th className="px-4 py-3 text-right font-normal">Trade {amount} test USDC</th>
              </tr>
            </thead>
            <tbody>
              {live.map((m) => {
                const s = byTicker.get(m.ticker);
                const pos = positions[m.pda];
                const edge = s?.fair != null ? s.fair - m.price : null;
                return (
                  <tr key={m.pda} className="border-b border-line last:border-0">
                    <td className="px-4 py-3">
                      <Link href={`/m/${m.ticker}`} className="flex items-center gap-3 hover:underline">
                        {s?.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={s.image} alt="" width={24} height={24} className="rounded-full" />
                        ) : (
                          <span className="grid h-6 w-6 place-items-center rounded-full bg-line text-[10px]">{m.ticker.slice(0, 2)}</span>
                        )}
                        <span>
                          <span className="font-medium">{m.ticker}</span> <span className="num text-muted">${m.strike.toFixed(2)}</span>
                          {m.test && <span className="ml-2 rounded bg-line px-1.5 text-[10px] text-muted">test</span>}
                          <span className="block max-w-48 truncate text-xs text-muted">{s?.name ?? ""}</span>
                        </span>
                      </Link>
                    </td>
                    <td className={`num px-4 py-3 text-right ${s?.move == null ? "text-muted" : s.move >= 0 ? "text-up" : "text-down"}`}>
                      {signed(s?.move ?? null)}
                      <span className="block text-[11px] text-muted">{s?.via ?? ""}</span>
                    </td>
                    <td className="num px-4 py-3 text-right">{pctP(s?.fair ?? null)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="num w-10 font-medium">{pctP(m.price)}</span>
                        <OddsBar market={m.price} model={s?.fair ?? null} />
                      </div>
                      {edge !== null && Math.abs(edge) >= 0.05 && (
                        <span className="text-[11px] text-muted">model is {edge > 0 ? "higher" : "lower"} by {Math.round(Math.abs(edge) * 100)} pts</span>
                      )}
                    </td>
                    <td className="num px-4 py-3 text-right text-xs">
                      {pos && pos.yes > 0.005 && <div className="text-up">{pos.yes.toFixed(2)} HIGHER</div>}
                      {pos && pos.no > 0.005 && <div className="text-down">{pos.no.toFixed(2)} LOWER</div>}
                      {(!pos || (pos.yes <= 0.005 && pos.no <= 0.005)) && <span className="text-muted">—</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <button
                        disabled={!ready || busy !== null}
                        onClick={() => trade(m, "usdcToYes", amount * 1e6)}
                        className="rounded-md bg-up px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                      >
                        {busy === `${m.pda}:usdcToYes` ? "…" : `Higher ↑ ${Math.round(m.price * 100)}¢`}
                      </button>{" "}
                      <button
                        disabled={!ready || busy !== null}
                        onClick={() => trade(m, "usdcToNo", amount * 1e6)}
                        className="rounded-md bg-down px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                      >
                        {busy === `${m.pda}:usdcToNo` ? "…" : `Lower ↓ ${Math.round((1 - m.price) * 100)}¢`}
                      </button>
                      {pos && (pos.yes > 0.005 || pos.no > 0.005) && (
                        <button
                          disabled={busy !== null}
                          onClick={() => (pos.yes > 0.005 ? trade(m, "yesToUsdc", Math.floor(pos.yes * 1e6)) : trade(m, "noToUsdc", Math.floor(pos.no * 1e6)))}
                          className="ml-2 text-xs text-muted underline hover:text-ink disabled:opacity-40"
                        >
                          sell
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {settled.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold tracking-tight">Settled and settling</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {settled.map((m) => {
              const pos = positions[m.pda];
              const won = m.winner === "yes" ? pos?.yes ?? 0 : m.winner === "no" ? pos?.no ?? 0 : 0;
              return (
                <div key={m.pda} className="rounded-lg border border-line bg-panel p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span>
                      <b>{m.ticker}</b> <span className="num text-muted">above ${m.strike.toFixed(2)}</span>
                      {m.test && <span className="ml-2 rounded bg-line px-1.5 text-[10px] text-muted">test</span>}
                    </span>
                    <span className="text-xs text-muted">{m.session}</span>
                  </div>
                  <div className="mt-1 text-xs">
                    {m.winner ? (
                      <span className={m.winner === "yes" ? "text-up" : "text-down"}>Opened {m.winner === "yes" ? "HIGHER" : "LOWER"}</span>
                    ) : (
                      <span className="text-muted">Waiting for the open</span>
                    )}
                    <span className="text-muted"> · started at {pctP(m.start)}</span>
                  </div>
                  {won > 0.005 && (
                    <button disabled={busy !== null} onClick={() => claim(m)} className="mt-2 rounded-md bg-accent px-3 py-1 text-xs font-medium text-white disabled:opacity-40">
                      Claim {won.toFixed(2)} test USDC
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
