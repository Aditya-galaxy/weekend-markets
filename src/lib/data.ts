import "server-only";
import { cacheLife } from "next/cache";
import { coinList, hourlyCandles, tokenizedStocks, tokenPools, type Candle } from "./coingecko";
import { stockHistory } from "./yahoo";
import { closeOf, marketState, nextTradingDay, overnightVenuesOpen } from "./market";

const QUOTES: Record<string, string> = {
  solana_EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: "USDC",
  solana_Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: "USDT",
  solana_So11111111111111111111111111111111111111112: "SOL",
};
const MIN_LIQUIDITY = 50_000;

export type Listing = {
  ticker: string; // Yahoo ticker, e.g. TSLA, BRK-B
  coinId: string;
  issuer: "xStocks" | "Ondo" | "Backpack";
  symbol: string;
  image: string;
  mint: string;
  pool: string;
  dex: string;
  pair: string;
  liquidity: number;
  volume24h: number;
  otherIssuers: number;
};

function issuerOf(id: string, symbol: string): { issuer: Listing["issuer"]; ticker: string } | null {
  const s = symbol.toUpperCase().replace(/\./g, "-");
  if (id.endsWith("-xstock")) return { issuer: "xStocks", ticker: s.slice(0, -1) };
  if (id.includes("ondo-tokenized") && s.endsWith("ON")) return { issuer: "Ondo", ticker: s.slice(0, -2) };
  if (id.endsWith("-backpack-securities")) return { issuer: "Backpack", ticker: s };
  return null;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

/** Every US stock with a liquid tokenized version on Solana, using the issuer with the deepest pool. */
export async function getListings(): Promise<Listing[]> {
  "use cache";
  cacheLife("hours");
  const [p1, p2, list] = await Promise.all([tokenizedStocks(1), tokenizedStocks(2), coinList()]);
  const mints = new Map(list.filter((c) => c.platforms?.solana).map((c) => [c.id, c.platforms.solana]));
  const candidates = [...p1, ...p2].flatMap((c) => {
    const mint = mints.get(c.id);
    const iss = issuerOf(c.id, c.symbol);
    return mint && iss && (c.total_volume ?? 0) > 20_000 ? [{ ...iss, coin: c, mint }] : [];
  });

  const found = await mapLimit(candidates, 8, async (c) => {
    const pools = await tokenPools(c.mint).catch(() => []);
    const self = `solana_${c.mint}`;
    const good = pools
      .map((p) => {
        const base = p.relationships.base_token.data.id, quote = p.relationships.quote_token.data.id;
        const other = base === self ? quote : quote === self ? base : null;
        return other && QUOTES[other] ? { p, other: QUOTES[other] } : null;
      })
      .filter((x) => x !== null)
      .sort((a, b) => Number(b.p.attributes.reserve_in_usd) - Number(a.p.attributes.reserve_in_usd));
    const best = good[0];
    if (!best || Number(best.p.attributes.reserve_in_usd) < MIN_LIQUIDITY) return null;
    return {
      ticker: c.ticker, coinId: c.coin.id, issuer: c.issuer, symbol: c.coin.symbol, image: c.coin.image, mint: c.mint,
      pool: best.p.attributes.address,
      dex: best.p.relationships.dex.data.id,
      pair: `${c.coin.symbol} / ${best.other}`,
      liquidity: Number(best.p.attributes.reserve_in_usd),
      volume24h: Number(best.p.attributes.volume_usd.h24 ?? 0),
      otherIssuers: 0,
    } satisfies Listing;
  });

  const byTicker = new Map<string, Listing[]>();
  for (const l of found) if (l) byTicker.set(l.ticker, [...(byTicker.get(l.ticker) ?? []), l]);
  return [...byTicker.values()]
    .map((ls) => {
      ls.sort((a, b) => b.liquidity - a.liquidity);
      return { ...ls[0], otherIssuers: ls.length - 1 };
    })
    .sort((a, b) => b.liquidity - a.liquidity);
}

/** Token price at an instant: close of the last full hourly candle ending at or before it. */
function tokenAt(candles: Map<number, number>, at: number): number | null {
  const hour = Math.floor(at / 3_600_000) * 3600;
  for (let k = 1; k <= 3; k++) {
    const v = candles.get(hour - 3600 * k);
    if (v) return v;
  }
  return null;
}

export type Call = {
  ticker: string;
  lastSession: string;
  nextSession: string;
  stockClose: number;
  /** What the call was read from: a Solana token symbol ("tslax") or a coin ("BTC"). */
  via: string;
  source: "token" | "crypto";
  refAtClose: number;
  refAtCutoff: number;
  forecast: number; // predicted gap, e.g. 0.012 = +1.2%
  actual: number; // real gap: next open / last close - 1
};

export type Row = Listing & {
  name: string;
  stockClose: number | null;
  tokenAtClose: number | null;
  tokenNow: number | null;
  move: number | null; // token move since the last close
  impliedOpen: number | null;
  calls: Call[];
};

export type Board = {
  asOf: number;
  market: { open: boolean; lastSession: string; nextSession: string; nextOpen: number; daysShut: number };
  rows: Row[];
};

/**
 * Live forecast for the next open plus every past weekend/holiday call.
 * Takes the listings as an argument: a cached function must not await another cached function's
 * in-flight promise, so callers fetch `getListings()` first.
 */
export async function getBoard(listings: Listing[]): Promise<Board> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  const now = new Date();
  const ms = marketState(now);

  const rows = await mapLimit(listings, 8, async (l): Promise<Row | null> => {
    const [candles, stock] = await Promise.all([
      hourlyCandles(l.pool, l.mint).catch(() => [] as Candle[]),
      stockHistory(l.ticker).catch(() => null),
    ]);
    if (!stock || candles.length === 0) return null;
    const px = new Map(candles.map((c) => [c[0], c[4]]));
    const tokenNow = candles[0][4];

    // Past closures of 3+ days (weekends, long weekends): forecast with token moves made while
    // nothing else traded the stock, score against the real open.
    const calls: Call[] = [];
    const s = stock.sessions;
    for (let i = 0; i + 1 < s.length; i++) {
      const a = s[i], b = s[i + 1];
      if (nextTradingDay(a.date) !== b.date) continue; // gap in Yahoo data
      if ((Date.parse(b.date) - Date.parse(a.date)) / 86400000 < 3) continue;
      const t0 = tokenAt(px, closeOf(a.date).getTime());
      const t1 = tokenAt(px, overnightVenuesOpen(b.date).getTime());
      if (!t0 || !t1) continue;
      calls.push({
        ticker: l.ticker, lastSession: a.date, nextSession: b.date, stockClose: a.close,
        via: l.symbol, source: "token", refAtClose: t0, refAtCutoff: t1, forecast: t1 / t0 - 1, actual: b.open / a.close - 1,
      });
    }

    let stockClose: number | null = null, tokenAtClose: number | null = null, move: number | null = null;
    if (!ms.open) {
      const last = s.find((x) => x.date === ms.lastSession);
      stockClose = last?.close ?? stock.last;
      tokenAtClose = tokenAt(px, ms.lastClose.getTime());
      move = tokenAtClose ? tokenNow / tokenAtClose - 1 : null;
    }
    return {
      ...l, name: stock.name, stockClose, tokenAtClose, tokenNow, move,
      impliedOpen: stockClose !== null && move !== null ? stockClose * (1 + move) : null,
      calls,
    };
  });

  const market = ms.open
    ? { open: true, lastSession: ms.session, nextSession: ms.session, nextOpen: 0, daysShut: 0 }
    : { open: false, lastSession: ms.lastSession, nextSession: ms.nextSession, nextOpen: ms.nextOpen.getTime(), daysShut: ms.daysShut };
  return { asOf: now.getTime(), market, rows: rows.filter((r) => r !== null) };
}

export type Score = { n: number; bigN: number; bigHits: number; maeNaive: number; maeModel: number };

/** How good were the calls? Direction on real gaps (>1%), and error vs guessing "no change". */
export function score(calls: Call[]): Score {
  const big = calls.filter((c) => Math.abs(c.actual) > 0.01);
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  return {
    n: calls.length,
    bigN: big.length,
    bigHits: big.filter((c) => Math.sign(c.forecast) === Math.sign(c.actual)).length,
    maeNaive: mean(calls.map((c) => Math.abs(c.actual))),
    maeModel: mean(calls.map((c) => Math.abs(c.actual - c.forecast))),
  };
}
