import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getChainMarkets, getResolutions, getWeekend } from "@/lib/weekend";
import { MarketsClient } from "@/components/markets-client";
import { explorerAccount, explorerTx } from "@/lib/pm/config";
import { pct, usd } from "@/lib/format";

type Props = { params: Promise<{ ticker: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const ticker = (await params).ticker.toUpperCase();
  return {
    title: `${ticker} weekend market · Weekend Markets`,
    description: `Will ${ticker} open above Friday's close? Trade it on Solana devnet with test USDC.`,
    openGraph: { images: [`/api/og/${ticker}`] },
  };
}

export default function MarketPage({ params }: Props) {
  return (
    <Suspense fallback={<p className="text-muted">Reading the market from Solana…</p>}>
      <Market params={params} />
    </Suspense>
  );
}

async function Market({ params }: Props) {
  await connection(); // live chain data: render per request
  const ticker = (await params).ticker.toUpperCase();
  const [w, markets, res] = await Promise.all([getWeekend(), getChainMarkets().catch(() => []), getResolutions().catch(() => [])]);
  const mine = markets.filter((m) => m.ticker === ticker);
  const s = w.stocks.find((x) => x.ticker === ticker);
  const past = res.filter((r) => r.ticker === ticker && !r.src.endsWith("-test"));
  const site = process.env.SITE_URL ?? "http://localhost:3219";
  const action = `${site}/api/actions/trade/${ticker}`;
  const dial = `https://dial.to/?action=solana-action:${encodeURIComponent(action)}&cluster=devnet`;

  return (
    <>
      <Link href="/" className="text-sm text-muted hover:text-ink">← All markets</Link>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">
        Will {ticker} open above {mine[0] ? usd(mine[0].strike) : "Friday's close"}?
      </h1>
      <p className="mt-2 max-w-2xl text-muted">
        {s ? (
          <>
            {s.name} closed at {usd(s.close)}. Since then {s.via} has moved <b className={s.move !== null && s.move >= 0 ? "text-up" : "text-down"}>{pct(s.move)}</b>,
            so Monday Open&apos;s model puts the chance of a higher open at <b>{s.fair !== null ? `${Math.round(s.fair * 100)}%` : "—"}</b>.
          </>
        ) : (
          "No forecast right now: Wall Street is open."
        )}
      </p>

      <div className="mt-6">
        {mine.length ? <MarketsClient initial={markets} stocks={w.stocks} only={ticker} /> : <p className="text-muted">No market for {ticker} yet. Markets open at Friday&apos;s close.</p>}
      </div>

      <section className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-line bg-panel p-4 text-sm">
          <h2 className="font-medium">Trade it from your own wallet</h2>
          <p className="mt-1 text-muted">
            This market is also a Solana Blink. Switch Phantom or Solflare to devnet, open the Blink, get free test USDC, and trade.
          </p>
          <a href={dial} target="_blank" rel="noreferrer" className="mt-3 inline-block rounded-md bg-ink px-3 py-1.5 text-xs font-medium text-bg">Open the Blink ↗</a>
          <p className="num mt-2 break-all text-[11px] text-muted">{action}</p>
        </div>
        <div className="rounded-lg border border-line bg-panel p-4 text-sm">
          <h2 className="font-medium">On-chain</h2>
          <ul className="mt-1 space-y-1 text-muted">
            {mine.slice(0, 4).map((m) => (
              <li key={m.pda}>
                {m.session}{m.test ? " (test)" : ""}:{" "}
                <a href={explorerAccount(m.pda)} target="_blank" rel="noreferrer" className="num text-accent hover:underline">{m.pda.slice(0, 6)}…</a>{" "}
                started {Math.round(m.start * 100)}%, {m.winner ? `opened ${m.winner === "yes" ? "higher" : "lower"}` : `now ${Math.round(m.price * 100)}%`}
              </li>
            ))}
            {past.map((r) => (
              <li key={r.sig}>
                Settled {r.session}: open {usd(r.open)} vs close {usd(r.close)} →{" "}
                <a href={explorerTx(r.sig)} target="_blank" rel="noreferrer" className="text-accent hover:underline">{r.outcome} (evidence ↗)</a>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
