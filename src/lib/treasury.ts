import "server-only";
import { cacheLife } from "next/cache";
import { coinHourly, publicTreasury } from "./coingecko";
import { stockHistory } from "./yahoo";
import { closeOf, marketState, nextTradingDay, overnightVenuesOpen } from "./market";
import type { Call } from "./data";

type Coin = "bitcoin" | "ethereum" | "solana";
const TICKER: Record<Coin, string> = { bitcoin: "BTC", ethereum: "ETH", solana: "SOL" };

/**
 * Companies whose value is mostly the crypto they hold. Holdings come from CoinGecko's public treasury
 * data; this list only says which holders are "treasury-first" (Coinbase, Tesla, Block etc. are operating
 * businesses where crypto is a small slice, so their stock doesn't follow the coin). Back-tested 2026-12-02,
 * see PLAN.md.
 */
const TREASURY_FIRST: Record<Coin, string[]> = {
  bitcoin: ["MSTR", "XXI", "ASST", "CEPO", "MARA", "ABTC", "CLSK", "HUT"],
  ethereum: ["BMNR", "SBET", "BTBT", "BTCS", "FGNX"],
  solana: ["FWDI", "DFDV", "UPXI", "HSDT"],
};

export type Confidence = "strong" | "moderate" | "weak";
/** In the back-test, calls were near-perfect when the coin moved >1.5% and a coin flip under ~0.5%. */
export const confidenceOf = (move: number): Confidence =>
  Math.abs(move) >= 0.015 ? "strong" : Math.abs(move) >= 0.005 ? "moderate" : "weak";

export type TreasuryRow = {
  ticker: string;
  name: string;
  coin: string; // BTC / ETH / SOL
  holdings: number;
  holdingsUsd: number;
  stockClose: number | null;
  coinMove: number | null;
  impliedOpen: number | null;
  confidence: Confidence | null;
  calls: Call[];
};

export type TreasuryBoard = { asOf: number; coinMoves: Record<string, number | null>; rows: TreasuryRow[] };

/** Price at or before an instant from an oldest-first [ms, price] series. */
function priceAt(series: [number, number][], at: number): number | null {
  let lo = 0, hi = series.length - 1, best: number | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid][0] <= at) { best = series[mid][1]; lo = mid + 1; } else hi = mid - 1;
  }
  // Ignore a price more than 3 hours stale.
  return best !== null && at - series[Math.max(0, lo - 1)][0] <= 3 * 3_600_000 ? best : null;
}

export async function getTreasuryBoard(): Promise<TreasuryBoard> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  const now = new Date();
  const ms = marketState(now);
  const coins = Object.keys(TREASURY_FIRST) as Coin[];

  const [holders, prices] = await Promise.all([
    Promise.all(coins.map((c) => publicTreasury(c))),
    Promise.all(coins.map((c) => coinHourly(c))),
  ]);

  const coinMoves: Record<string, number | null> = {};
  coins.forEach((c, i) => {
    const series = prices[i];
    const atClose = ms.open ? null : priceAt(series, ms.lastClose.getTime());
    coinMoves[TICKER[c]] = atClose ? series[series.length - 1][1] / atClose - 1 : null;
  });

  const jobs = coins.flatMap((c, i) =>
    TREASURY_FIRST[c].map((ticker) => ({ c, i, ticker, co: holders[i].find((h) => h.symbol === `${ticker}.US`) })),
  );

  const rows = await Promise.all(
    jobs.map(async ({ c, i, ticker, co }): Promise<TreasuryRow | null> => {
      const stock = await stockHistory(ticker).catch(() => null);
      if (!stock || !co) return null;
      const series = prices[i];
      const s = stock.sessions;
      const calls: Call[] = [];
      for (let k = 0; k + 1 < s.length; k++) {
        const a = s[k], b = s[k + 1];
        if (nextTradingDay(a.date) !== b.date) continue;
        if ((Date.parse(b.date) - Date.parse(a.date)) / 86400000 < 3) continue;
        const p0 = priceAt(series, closeOf(a.date).getTime());
        const p1 = priceAt(series, overnightVenuesOpen(b.date).getTime());
        if (!p0 || !p1) continue;
        calls.push({
          ticker, lastSession: a.date, nextSession: b.date, stockClose: a.close,
          via: TICKER[c], source: "crypto", refAtClose: p0, refAtCutoff: p1,
          forecast: p1 / p0 - 1, actual: b.open / a.close - 1,
        });
      }
      const move = coinMoves[TICKER[c]];
      const stockClose = ms.open ? null : (s.find((x) => x.date === ms.lastSession)?.close ?? stock.last);
      return {
        ticker, name: stock.name, coin: TICKER[c],
        holdings: co.total_holdings, holdingsUsd: co.total_current_value_usd,
        stockClose, coinMove: move,
        impliedOpen: stockClose !== null && move !== null ? stockClose * (1 + move) : null,
        confidence: move !== null ? confidenceOf(move) : null,
        calls,
      };
    }),
  );
  return { asOf: now.getTime(), coinMoves, rows: rows.filter((r) => r !== null) };
}
