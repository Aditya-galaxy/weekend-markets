import "server-only";
import { getBoard, getListings, type Board } from "./data";
import { getTreasuryBoard } from "./treasury";

export type Forecast = {
  ticker: string;
  name: string;
  via: string; // "tslax on Solana" or "BTC held"
  close: number | null;
  move: number | null;
  impliedOpen: number | null;
  market: Board["market"];
};

/** Everything that can be called, keyed by ticker. Token forecast wins when a stock has both. */
export async function getForecasts(): Promise<Map<string, Forecast>> {
  const [board, treasury] = await Promise.all([getListings().then(getBoard), getTreasuryBoard()]);
  const out = new Map<string, Forecast>();
  for (const r of treasury.rows) {
    out.set(r.ticker, {
      ticker: r.ticker, name: r.name, via: `${r.coin} held`, close: r.stockClose, move: r.coinMove,
      impliedOpen: r.impliedOpen, market: board.market,
    });
  }
  for (const r of board.rows) {
    out.set(r.ticker, {
      ticker: r.ticker, name: r.name, via: `${r.symbol} on Solana`, close: r.stockClose, move: r.move,
      impliedOpen: r.impliedOpen, market: board.market,
    });
  }
  return out;
}

/** Calls are open while the US market is shut, until the next open. */
export const callsOpen = (f: Forecast, now = Date.now()) => !f.market.open && now < f.market.nextOpen;
