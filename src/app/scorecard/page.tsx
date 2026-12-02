import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { getBoard, getListings, score, type Call } from "@/lib/data";
import { getTreasuryBoard } from "@/lib/treasury";
import { nyDay, pct, tone, usd } from "@/lib/format";

export const metadata: Metadata = { title: "Scorecard · Monday Open" };

export default function Scorecard() {
  return (
    <>
      <section className="mb-8 max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Scorecard</h1>
        <p className="mt-3 text-muted">
          Every weekend and long weekend we have data for. Each call uses only what moved between the Friday close
          and Sunday 8pm ET, when overnight brokers start trading US stocks again: the stock&apos;s token on Solana, or
          for crypto-treasury companies the coin they hold. It is graded against the real open.
        </p>
      </section>
      <Suspense fallback={<p className="text-muted">Grading past weekends…</p>}>
        <Weekends />
      </Suspense>
    </>
  );
}

async function Weekends() {
  await connection(); // needs the CoinGecko key, which only exists at runtime
  const [board, treasury] = await Promise.all([getListings().then(getBoard), getTreasuryBoard()]);
  const byWeekend = new Map<string, Call[]>();
  for (const c of [...board.rows, ...treasury.rows].flatMap((r) => r.calls)) {
    byWeekend.set(c.nextSession, [...(byWeekend.get(c.nextSession) ?? []), c]);
  }
  const weekends = [...byWeekend.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  if (weekends.length === 0) return <p className="text-muted">No complete weekends in the data yet.</p>;
  return (
    <div className="space-y-6">
      {weekends.map(([next, calls]) => {
        const tok = score(calls.filter((c) => c.source === "token"));
        const cry = score(calls.filter((c) => c.source === "crypto"));
        calls.sort((a, b) => Math.abs(b.actual) - Math.abs(a.actual));
        return (
          <section key={next} className="rounded-lg border border-line bg-panel">
            <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
              <h2 className="font-medium">{nyDay(calls[0].lastSession)} close → {nyDay(next)} open</h2>
              <span className="text-xs text-muted">
                direction right on gaps &gt;1%: tokens {tok.bigHits}/{tok.bigN} · treasury coins {cry.bigHits}/{cry.bigN}
              </span>
            </header>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="px-4 py-2 font-normal">Stock</th>
                    <th className="px-4 py-2 text-right font-normal">Close</th>
                    <th className="px-4 py-2 font-normal">Read from</th>
                    <th className="px-4 py-2 text-right font-normal">Forecast</th>
                    <th className="px-4 py-2 text-right font-normal">Opened</th>
                    <th className="px-4 py-2 text-right font-normal">Call</th>
                  </tr>
                </thead>
                <tbody>
                  {calls.map((c) => {
                    const graded = Math.abs(c.actual) > 0.01;
                    const right = Math.sign(c.forecast) === Math.sign(c.actual);
                    return (
                      <tr key={c.ticker + c.source} className="border-t border-line">
                        <td className="px-4 py-2 font-medium">{c.ticker}</td>
                        <td className="px-4 py-2 text-xs text-muted">{c.source === "token" ? `${c.via} on Solana` : `${c.via} held`}</td>
                        <td className="num px-4 py-2 text-right">{usd(c.stockClose)}</td>
                        <td className={`num px-4 py-2 text-right ${tone(c.forecast)}`}>{pct(c.forecast)}</td>
                        <td className={`num px-4 py-2 text-right ${tone(c.actual)}`}>{pct(c.actual)}</td>
                        <td className="px-4 py-2 text-right text-xs">
                          {!graded ? <span className="text-muted">small gap</span> : right ? <span className="text-up">✓ right way</span> : <span className="text-down">✗ wrong way</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
      <p className="text-xs text-muted">
        <a href="https://www.coingecko.com/en/api" className="underline">Data by Coingecko API</a> · Yahoo Finance opens and closes.
      </p>
    </div>
  );
}
