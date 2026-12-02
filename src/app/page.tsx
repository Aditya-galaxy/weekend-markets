import { Suspense } from "react";
import Link from "next/link";
import { getChainMarkets, getWeekend } from "@/lib/weekend";
import { MarketsClient } from "@/components/markets-client";
import { Countdown } from "@/components/market-table";
import { nyClock, nyDay } from "@/lib/format";

export default function Home() {
  return (
    <>
      <section className="mb-8 max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Wall Street is shut. Trade the open.</h1>
        <p className="mt-3 text-muted">
          Every weekend the US market closes for 65 hours, but tokenized stocks and crypto keep trading on Solana.
          Each Friday at the close, Weekend Markets opens one market per stock: <i>will it open above Friday&apos;s
          close?</i> Odds start where <Link href="/forecast" className="text-accent underline underline-offset-2">Monday Open&apos;s forecast</Link> puts them,
          a pm-AMM keeps them tradable all weekend, and the market settles at Monday&apos;s real open.
        </p>
        <p className="mt-2 text-xs text-muted">
          Solana devnet with test USDC: your browser gets a free test wallet, nothing here is real money.
        </p>
      </section>
      <Suspense fallback={<p className="text-muted">Reading markets from Solana…</p>}>
        <Live />
      </Suspense>
    </>
  );
}

async function Live() {
  const [w, markets] = await Promise.all([getWeekend(), getChainMarkets().catch(() => [])]);
  const now = Date.now() / 1000;
  const live = markets.filter((m) => !m.resolved && m.endTs > now);
  const closesAt = live.length ? Math.min(...live.map((m) => m.endTs)) * 1000 : null;
  const stocks = w.stocks.map(({ ticker, name, image, via, close, move, fair }) => ({ ticker, name, image, via, close, move, fair }));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-panel px-4 py-3 text-sm">
        <span className={`inline-block h-2 w-2 rounded-full ${live.length ? "bg-up" : "bg-muted"}`} />
        {live.length && closesAt ? (
          <span>
            <b>{live.length} markets open.</b> Trading stops at the open, {nyClock(closesAt)}: <Countdown to={closesAt} />
          </span>
        ) : w.market.open ? (
          <span>Wall Street is open. New markets open at Friday&apos;s close (4:00pm ET).</span>
        ) : (
          <span>Wall Street is shut until {nyDay(w.market.nextSession)}. Weekend markets open at Friday&apos;s close.</span>
        )}
      </div>
      <MarketsClient initial={markets} stocks={stocks} />
      <p className="mt-3 text-xs text-muted">
        <b>Model</b> is Monday Open&apos;s probability that the stock opens above its close, from the token or coin move since
        the close and how wrong that forecast was on past weekends. <b>Market</b> is the price of a HIGHER share (pays 1 test
        USDC if it opens above). Markets run on Predict&apos;s pm-AMM ·{" "}
        <a href="https://www.coingecko.com/en/api" className="underline">Data by Coingecko API</a>
      </p>
    </>
  );
}
