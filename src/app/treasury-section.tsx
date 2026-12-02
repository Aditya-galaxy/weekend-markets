import Link from "next/link";
import { getTreasuryBoard, type Confidence, type TreasuryRow } from "@/lib/treasury";
import { score } from "@/lib/data";
import { compact, pct, tone, usd } from "@/lib/format";

const CONF: Record<Confidence, string> = {
  strong: "text-up",
  moderate: "text-ink",
  weak: "text-muted",
};

export async function TreasurySection({ marketOpen }: { marketOpen: boolean }) {
  const t = await getTreasuryBoard();
  const calls = t.rows.flatMap((r) => r.calls);
  const all = score(calls);
  const strong = score(calls.filter((c) => Math.abs(c.forecast) >= 0.015));
  const rows = [...t.rows].sort((a, b) => b.holdingsUsd - a.holdingsUsd);

  return (
    <section className="mt-12">
      <h2 className="text-xl font-semibold tracking-tight">Crypto-treasury stocks</h2>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Most of these companies have no token on Solana, but their value is mostly the BTC, ETH or SOL they hold,
        and those coins trade all weekend. Holdings come from CoinGecko&apos;s public treasury data; the forecast is
        the coin&apos;s move since the close.
      </p>

      <div className="my-4 grid gap-3 sm:grid-cols-3">
        <Coin label="BTC" move={t.coinMoves.BTC} marketOpen={marketOpen} />
        <Coin label="ETH" move={t.coinMoves.ETH} marketOpen={marketOpen} />
        <Coin label="SOL" move={t.coinMoves.SOL} marketOpen={marketOpen} />
      </div>
      <p className="mb-4 text-sm">
        Past weekends: direction right on <b className="num">{all.bigHits}/{all.bigN}</b> real gaps
        {strong.bigN > 0 && (
          <>, and <b className="num">{strong.bigHits}/{strong.bigN}</b> when the coin moved more than 1.5%</>
        )}
        . Small coin moves are close to a coin flip, so each call is labelled by strength.
      </p>

      {!marketOpen && (
        <div className="overflow-x-auto rounded-lg border border-line bg-panel">
          <table className="w-full min-w-[780px] text-sm">
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-line">
                <th className="px-4 py-3 font-normal">Stock</th>
                <th className="px-4 py-3 font-normal">Holds</th>
                <th className="px-4 py-3 text-right font-normal">Last close</th>
                <th className="px-4 py-3 text-right font-normal">Coin since close</th>
                <th className="px-4 py-3 text-right font-normal">Implied open</th>
                <th className="px-4 py-3 text-right font-normal">Call strength</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => <Line key={r.ticker} r={r} />)}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Coin({ label, move, marketOpen }: { label: string; move: number | null; marketOpen: boolean }) {
  return (
    <div className="rounded-lg border border-line bg-panel p-4">
      <div className="text-xs text-muted">{label} since the stock market closed</div>
      <div className={`num mt-1 text-2xl ${tone(move)}`}>{marketOpen ? "market open" : pct(move)}</div>
    </div>
  );
}

function Line({ r }: { r: TreasuryRow }) {
  return (
    <tr className="border-b border-line last:border-0">
      <td className="px-4 py-3">
        <div className="font-medium">{r.ticker}</div>
        <div className="max-w-48 truncate text-xs text-muted">{r.name}</div>
      </td>
      <td className="px-4 py-3 text-xs text-muted">
        <span className="num">{compact(r.holdings)}</span> {r.coin} · ${compact(r.holdingsUsd)}
      </td>
      <td className="num px-4 py-3 text-right">{usd(r.stockClose)}</td>
      <td className={`num px-4 py-3 text-right ${tone(r.coinMove)}`}>{pct(r.coinMove)}</td>
      <td className="num px-4 py-3 text-right font-medium">{usd(r.impliedOpen)}</td>
      <td className={`px-4 py-3 text-right text-xs ${r.confidence ? CONF[r.confidence] : "text-muted"}`}>{r.confidence ?? "—"}</td>
      <td className="px-4 py-3 text-right text-xs">
        <Link href={`/call/${r.ticker}`} className="font-medium text-accent hover:underline">Call it</Link>
      </td>
    </tr>
  );
}
