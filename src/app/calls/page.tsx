import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getCallsBoard } from "@/lib/calls";
import { explorerTx, REFERENCE } from "@/lib/solana";
import { nyDay, pct, tone } from "@/lib/format";

export const metadata: Metadata = { title: "Leaderboard · Monday Open" };

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export default function Calls() {
  return (
    <>
      <section className="mb-8 max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Leaderboard</h1>
        <p className="mt-3 text-muted">
          Every call made through a Monday Open Blink is a memo on Solana, tagged with{" "}
          <a href={`https://solscan.io/account/${REFERENCE}`} className="num text-accent underline" target="_blank" rel="noreferrer">{short(REFERENCE)}</a>.
          This page reads them straight from the chain and grades them against the real open. No database, no sign-up.
        </p>
      </section>
      <Suspense fallback={<p className="text-muted">Reading calls from Solana…</p>}>
        <Board />
      </Suspense>
    </>
  );
}

async function Board() {
  const b = await getCallsBoard();
  if (b.calls.length === 0) {
    return (
      <p className="rounded-lg border border-line bg-panel p-4 text-sm text-muted">
        No calls on chain yet. Pick a stock on the <Link href="/" className="text-accent underline">board</Link> and make the first one.
      </p>
    );
  }
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <section>
        <h2 className="mb-3 font-medium">Callers</h2>
        <div className="overflow-x-auto rounded-lg border border-line bg-panel">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-line"><th className="px-4 py-2 font-normal">Wallet</th><th className="px-4 py-2 text-right font-normal">Right</th><th className="px-4 py-2 text-right font-normal">Pending</th></tr>
            </thead>
            <tbody>
              {b.players.map((p) => (
                <tr key={p.wallet} className="border-b border-line last:border-0">
                  <td className="num px-4 py-2">{short(p.wallet)}</td>
                  <td className="num px-4 py-2 text-right">{p.right}/{p.graded}</td>
                  <td className="num px-4 py-2 text-right text-muted">{p.pending}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2 className="mb-3 font-medium">Latest calls</h2>
        <ul className="divide-y divide-line rounded-lg border border-line bg-panel text-sm">
          {b.calls.slice(0, 50).map((c) => (
            <li key={c.sig} className="flex items-center justify-between gap-3 px-4 py-2">
              <span>
                <span className="num text-muted">{short(c.wallet)}</span> says <b>{c.ticker}</b> opens {c.dir === "up" ? "higher" : "lower"} {nyDay(c.session)}
              </span>
              <span className="flex items-center gap-3 text-xs">
                {c.result === "pending" ? <span className="text-muted">pending</span> : (
                  <span className={c.result === "right" ? "text-up" : "text-down"}>{c.result === "right" ? "✓" : "✗"} <span className={`num ${tone(c.actual)}`}>{pct(c.actual)}</span></span>
                )}
                <a href={explorerTx(c.sig)} target="_blank" rel="noreferrer" className="text-accent">tx ↗</a>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
