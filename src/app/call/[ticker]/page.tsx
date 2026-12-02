import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { connection } from "next/server";
import { callsOpen, getForecasts } from "@/lib/forecast";
import { getCallsBoard } from "@/lib/calls";
import { nyClock, nyDay, pct, tone, usd } from "@/lib/format";

type Props = { params: Promise<{ ticker: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const ticker = (await params).ticker.toUpperCase();
  const title = `Where will ${ticker} open? · Monday Open`;
  return {
    title,
    description: "Wall Street is closed. Solana isn't. Make your call; it's written to Solana and graded at the open.",
    openGraph: { title, images: [`/api/og/${ticker}`] },
    twitter: { card: "summary_large_image", title, images: [`/api/og/${ticker}`] },
  };
}

export default function CallPage({ params }: Props) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Call params={params} />
    </Suspense>
  );
}

async function Call({ params }: Props) {
  await connection(); // reads the clock: whether calls are still open
  const ticker = (await params).ticker.toUpperCase();
  const [forecasts, board, h] = await Promise.all([getForecasts(), getCallsBoard(), headers()]);
  const f = forecasts.get(ticker);
  if (!f) return <p className="text-muted">No forecast for {ticker}. <Link href="/" className="underline">Back to the board</Link></p>;

  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const actionUrl = `${origin}/api/actions/call/${ticker}`;
  const blink = `https://dial.to/?action=${encodeURIComponent(`solana-action:${actionUrl}`)}`;
  const share = `https://x.com/intent/post?text=${encodeURIComponent(`Where will $${ticker} open? Solana says ${pct(f.move)}. Make your call on-chain 👇`)}&url=${encodeURIComponent(`${origin}/call/${ticker}`)}`;
  const crowd = board.crowd[ticker] ?? { up: 0, down: 0 };
  const total = crowd.up + crowd.down;
  const open = callsOpen(f);

  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,360px)_1fr]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/og/${ticker}`} alt={`${ticker} forecast card`} width={360} height={360} className="w-full max-w-[360px] rounded-xl border border-line" />
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Where will {ticker} open?</h1>
        <p className="mt-2 text-muted">{f.name}</p>
        <dl className="mt-6 grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-muted">Close {nyDay(f.market.lastSession)}</dt><dd className="num mt-1 text-lg">{usd(f.close)}</dd></div>
          <div><dt className="text-xs text-muted">Solana says</dt><dd className={`num mt-1 text-lg ${tone(f.move)}`}>{pct(f.move)}</dd></div>
          <div><dt className="text-xs text-muted">Implied open</dt><dd className="num mt-1 text-lg">{usd(f.impliedOpen)}</dd></div>
        </dl>
        <p className="mt-2 text-xs text-muted">Read from {f.via}.</p>

        <div className="mt-6 rounded-lg border border-line bg-panel p-4 text-sm">
          {open ? (
            <>
              <p>
                Calls close at <b>{nyClock(f.market.nextOpen)}</b>. Your call is a Solana memo transaction (network fee
                only, no bet), graded at the open on the <Link href="/calls" className="text-accent underline">leaderboard</Link>.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <a href={blink} target="_blank" rel="noreferrer" className="rounded-md bg-accent px-4 py-2 font-medium text-white">Make your call (Blink) ↗</a>
                <a href={share} target="_blank" rel="noreferrer" className="rounded-md border border-line px-4 py-2">Share on X ↗</a>
              </div>
            </>
          ) : (
            <p>The US market is open. Calls reopen at the close.</p>
          )}
        </div>

        <div className="mt-6 text-sm">
          <div className="text-xs text-muted">The crowd so far</div>
          {total === 0 ? (
            <p className="mt-1 text-muted">No calls yet for this open.</p>
          ) : (
            <div className="mt-2">
              <div className="flex h-2 overflow-hidden rounded-full bg-line">
                <div className="bg-up" style={{ width: `${(100 * crowd.up) / total}%` }} />
                <div className="bg-down" style={{ width: `${(100 * crowd.down) / total}%` }} />
              </div>
              <div className="num mt-1 flex justify-between text-xs"><span className="text-up">{crowd.up} higher</span><span className="text-down">{crowd.down} lower</span></div>
            </div>
          )}
        </div>
        <p className="mt-6 text-xs text-muted"><a href="https://www.coingecko.com/en/api" className="underline">Data by Coingecko API</a></p>
      </div>
    </div>
  );
}
