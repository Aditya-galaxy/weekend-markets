import { connection } from "next/server";
import { Suspense } from "react";
import Link from "next/link";
import { getBoard, getListings, score, type Board, type Row } from "@/lib/data";
import { TreasurySection } from "./treasury-section";
import { compact, dexName, jupiterUrl, nyClock, nyDay, pct, tone, usd } from "@/lib/format";

export default function Home() {
  return (
    <>
      <section className="mb-8 max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Wall Street is closed. Solana isn&apos;t.</h1>
        <p className="mt-3 text-muted">
          Tokenized versions of US stocks trade on Solana around the clock. When the market shuts for the weekend,
          their prices keep moving. This page turns those moves into a forecast for the next open, and the{" "}
          <Link href="/scorecard" className="text-accent underline underline-offset-2">scorecard</Link> grades every past call.
        </p>
      </section>
      <Suspense fallback={<p className="text-muted">Reading Solana pools…</p>}>
        <BoardView />
      </Suspense>
    </>
  );
}

async function BoardView() {
  await connection(); // needs the CoinGecko key, which only exists at runtime
  const board = await getBoard(await getListings());
  const all = score(board.rows.flatMap((r) => r.calls));
  return (
    <>
      <Status board={board} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Direction right on real gaps (>1%)" value={`${all.bigHits} / ${all.bigN}`} sub={all.bigN ? `${Math.round((100 * all.bigHits) / all.bigN)}% of calls` : ""} />
        <Stat label="Average miss, guessing “no change”" value={pct(all.maeNaive).slice(1)} sub={`${all.n} stock-weekends`} />
        <Stat label="Average miss, using the Solana price" value={pct(all.maeModel).slice(1)} sub={all.maeModel < all.maeNaive ? "better than no change" : "not better than no change"} />
      </div>
      {board.market.open ? <OpenNotice board={board} /> : <ForecastTable board={board} />}
      <p className="mt-3 text-xs text-muted">
        Updated {nyClock(board.asOf)} · token prices from the deepest USDC/SOL pool per stock ·{" "}
        <a href="https://www.coingecko.com/en/api" className="underline">Data by Coingecko API</a>
      </p>
      <Suspense fallback={<p className="mt-12 text-muted">Reading crypto treasuries…</p>}>
        <TreasurySection marketOpen={board.market.open} />
      </Suspense>
    </>
  );
}

function Status({ board }: { board: Board }) {
  const m = board.market;
  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-panel px-4 py-3 text-sm">
      <span className={`inline-block h-2 w-2 rounded-full ${m.open ? "bg-up" : "bg-down"}`} />
      {m.open ? (
        <span>US market is open. Forecasts restart at the close.</span>
      ) : (
        <span>
          US market closed since {nyDay(m.lastSession)}. Next open <b>{nyClock(m.nextOpen)}</b>
          {m.daysShut >= 3 ? " — a weekend gap, the kind the scorecard grades." : " — overnight gap (other venues also trade overnight)."}
        </span>
      )}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-lg border border-line bg-panel p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="num mt-1 text-2xl">{value}</div>
      <div className="mt-1 text-xs text-muted">{sub}</div>
    </div>
  );
}

function Stock({ r }: { r: Row }) {
  return (
    <div className="flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={r.image} alt="" width={24} height={24} className="rounded-full" />
      <div>
        <div className="font-medium">{r.ticker}</div>
        <div className="max-w-44 truncate text-xs text-muted">{r.name}</div>
      </div>
    </div>
  );
}

function ForecastTable({ board }: { board: Board }) {
  const rows = [...board.rows].sort((a, b) => Math.abs(b.move ?? 0) - Math.abs(a.move ?? 0));
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-panel">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="text-left text-xs text-muted">
          <tr className="border-b border-line">
            <th className="px-4 py-3 font-normal">Stock</th>
            <th className="px-4 py-3 text-right font-normal">Close {nyDay(board.market.lastSession)}</th>
            <th className="px-4 py-3 text-right font-normal">Token since close</th>
            <th className="px-4 py-3 text-right font-normal">Implied open</th>
            <th className="px-4 py-3 font-normal">Priced from</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.ticker} className="border-b border-line last:border-0">
              <td className="px-4 py-3"><Stock r={r} /></td>
              <td className="num px-4 py-3 text-right">{usd(r.stockClose)}</td>
              <td className={`num px-4 py-3 text-right ${tone(r.move)}`}>{pct(r.move)}</td>
              <td className="num px-4 py-3 text-right font-medium">{usd(r.impliedOpen)}</td>
              <td className="px-4 py-3 text-xs text-muted">
                {r.symbol} · {dexName(r.dex)} · ${compact(r.liquidity)} deep
                {r.otherIssuers > 0 && <> · +{r.otherIssuers} issuer{r.otherIssuers > 1 ? "s" : ""}</>}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-right text-xs">
                <Link href={`/m/${r.ticker}`} className="font-medium text-accent hover:underline">Trade</Link>
                <span className="text-muted"> · </span>
                <a href={jupiterUrl(r.mint)} target="_blank" rel="noreferrer" className="text-muted hover:underline">Jupiter ↗</a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OpenNotice({ board }: { board: Board }) {
  const last = board.rows.flatMap((r) => r.calls).reduce((m, c) => (c.nextSession > m ? c.nextSession : m), "");
  return (
    <p className="rounded-lg border border-line bg-panel p-4 text-sm text-muted">
      While the market is open, the stock itself sets the price. See how the last weekend&apos;s calls for{" "}
      {last ? nyDay(last) : "the last open"} turned out on the <Link href="/scorecard" className="text-accent underline">scorecard</Link>.
    </p>
  );
}
