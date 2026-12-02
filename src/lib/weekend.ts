import "server-only";
import { Connection, PublicKey } from "@solana/web3.js";
import { PmAmmClient, type MarketAccount } from "@pm-amm/sdk";
import { getBoard, getListings, type Board, type Call } from "./data";
import { getTreasuryBoard } from "./treasury";
import { closeOf, overnightVenuesOpen } from "./market";
import { fairProb, spreads } from "./odds";
import { marketState } from "./pm/helpers";
import { AUTHORITY, DEVNET_RPC, PROGRAM_ID, USDC_MINT, parseEvidence, parseName, type Evidence } from "./pm/config";

const MAX_TOKEN_MARKETS = 9;
const MAX_TREASURY_MARKETS = 3;

export type Stock = {
  ticker: string;
  name: string;
  image: string | null;
  via: string; // "TSLAx on Solana" or "BTC held"
  close: number | null;
  move: number | null;
  impliedOpen: number | null;
  /** Monday Open's probability that the stock opens above its close. */
  fair: number | null;
};

/** Model's call for a finished session, used to grade markets. */
export type Grade = { ticker: string; session: string; close: number; open: number; model: number };

export type Weekend = {
  asOf: number;
  market: Board["market"];
  /** True while markets can be created: US market shut for 3+ days (weekends, long weekends). */
  weekend: boolean;
  stocks: Stock[];
  grades: Grade[];
};

export async function getWeekend(): Promise<Weekend> {
  const [board, treasury] = await Promise.all([getListings().then(getBoard), getTreasuryBoard()]);
  const callsBy = new Map<string, Call[]>();
  for (const r of board.rows) callsBy.set(r.ticker, r.calls);
  for (const r of treasury.rows) if (!callsBy.has(r.ticker)) callsBy.set(r.ticker, r.calls);
  const sp = spreads(callsBy);
  const spreadOf = (t: string) => sp.get(t) ?? sp.get("*")!;

  const m = board.market;
  const now = Date.now();
  let stillToCome = 0;
  if (!m.open) {
    const cutoff = overnightVenuesOpen(m.nextSession).getTime();
    const start = closeOf(m.lastSession).getTime();
    stillToCome = cutoff > start ? Math.max(0, Math.min(1, (cutoff - now) / (cutoff - start))) : 0;
  }

  const tokenStocks: Stock[] = board.rows
    .filter((r) => r.stockClose !== null && r.move !== null)
    .slice(0, MAX_TOKEN_MARKETS)
    .map((r) => ({
      ticker: r.ticker, name: r.name, image: r.image, via: `${r.symbol} on Solana`, close: r.stockClose, move: r.move,
      impliedOpen: r.impliedOpen, fair: fairProb(r.move!, spreadOf(r.ticker), stillToCome),
    }));
  const taken = new Set(tokenStocks.map((s) => s.ticker));
  const treasuryStocks: Stock[] = [...treasury.rows]
    .filter((r) => !taken.has(r.ticker) && r.stockClose !== null && r.coinMove !== null)
    .sort((a, b) => b.holdingsUsd - a.holdingsUsd)
    .slice(0, MAX_TREASURY_MARKETS)
    .map((r) => ({
      ticker: r.ticker, name: r.name, image: null, via: `${r.coin} held`, close: r.stockClose, move: r.coinMove,
      impliedOpen: r.impliedOpen, fair: fairProb(r.coinMove!, spreadOf(r.ticker), stillToCome),
    }));

  const recent = new Date(now - 21 * 86_400_000).toISOString().slice(0, 10);
  const grades: Grade[] = [...callsBy.entries()].flatMap(([t, cs]) =>
    cs.filter((c) => c.nextSession >= recent).map((c) => ({
      ticker: t, session: c.nextSession, close: c.stockClose, open: c.stockClose * (1 + c.actual),
      model: fairProb(c.forecast, spreadOf(t), 0),
    })),
  );

  return { asOf: now, market: m, weekend: !m.open && m.daysShut >= 3, stocks: [...tokenStocks, ...treasuryStocks], grades };
}

// ---- on-chain markets --------------------------------------------------------

export type ChainMarket = {
  pda: string;
  marketId: string;
  ticker: string;
  strike: number;
  session: string;
  test: boolean;
  yesMint: string;
  noMint: string;
  startTs: number;
  endTs: number;
  start: number; // seeded YES price
  price: number; // current YES price (1/0 once resolved)
  poolValue: number; // mUSDC
  resolved: boolean;
  winner: "yes" | "no" | null;
};

const connection = () => new Connection(DEVNET_RPC, "confirmed");
export const readClient = () => PmAmmClient.readOnly(connection(), new PublicKey(PROGRAM_ID), new PublicKey(USDC_MINT));

function toChain(pda: PublicKey, m: MarketAccount): ChainMarket | null {
  const name = Buffer.from(m.name as number[]).toString("utf8").replace(/\0+$/, "");
  const p = parseName(name);
  if (!p || p.ticker === "PRACTICE") return null;
  const s = marketState(m);
  return {
    pda: pda.toBase58(), marketId: m.marketId.toString(), ...p,
    yesMint: m.yesMint.toBase58(), noMint: m.noMint.toBase58(),
    startTs: m.startTs.toNumber(), endTs: m.endTs.toNumber(),
    start: m.initialPriceBps / 10_000, price: s.price,
    poolValue: (s.lEff * Math.exp(-(((s.y - s.x) / s.lEff) ** 2) / 2)) / Math.sqrt(2 * Math.PI) / 1e6,
    resolved: m.resolved, winner: s.winner,
  };
}

let chainCache: { at: number; data: ChainMarket[] } | null = null;

/** Every Weekend Markets market: pm-AMM markets whose authority is our keeper, read in one RPC call. */
export async function getChainMarkets(maxAgeMs = 15_000): Promise<ChainMarket[]> {
  if (chainCache && Date.now() - chainCache.at < maxAgeMs) return chainCache.data;
  if (inflight) return inflight;
  inflight = readChainMarkets()
    .then((data) => ((chainCache = { at: Date.now(), data }), data))
    .catch((e) => {
      // Public devnet RPC rate-limits: serve the last good read rather than an empty board.
      if (chainCache) return chainCache.data;
      throw e;
    })
    .finally(() => (inflight = null));
  return inflight;
}

let inflight: Promise<ChainMarket[]> | null = null;

async function readChainMarkets(): Promise<ChainMarket[]> {
  const all = await (readClient().program.account as unknown as {
    market: { all(f: unknown[]): Promise<{ publicKey: PublicKey; account: MarketAccount }[]> };
  }).market.all([{ memcmp: { offset: 8, bytes: AUTHORITY } }]);
  return all.map((a) => toChain(a.publicKey, a.account)).filter((x) => x !== null).sort((a, b) => b.endTs - a.endTs || a.ticker.localeCompare(b.ticker));
}

/** Markets still trading, and when the first of them closes (ms). */
export function liveMarkets(ms: ChainMarket[]): { live: ChainMarket[]; closesAt: number | null } {
  const now = Date.now() / 1000;
  const live = ms.filter((m) => !m.resolved && m.endTs > now);
  return { live, closesAt: live.length ? Math.min(...live.map((m) => m.endTs)) * 1000 : null };
}

export async function getChainMarket(pda: string): Promise<{ market: MarketAccount; view: ChainMarket } | null> {
  const key = new PublicKey(pda);
  const m = await readClient().fetchMarket(key);
  const view = m && toChain(key, m);
  return m && view ? { market: m, view } : null;
}

// ---- resolution evidence -----------------------------------------------------

export type Resolution = Evidence & { sig: string; time: number };
let evCache: { at: number; data: Resolution[] } | null = null;

/** Resolution memos written by the keeper, read from the keeper's own transaction history. */
export async function getResolutions(): Promise<Resolution[]> {
  if (evCache && Date.now() - evCache.at < 60_000) return evCache.data;
  const sigs = await connection().getSignaturesForAddress(new PublicKey(AUTHORITY), { limit: 1000 });
  const data = sigs.flatMap((s) => {
    const e = !s.err && s.memo ? parseEvidence(s.memo) : null;
    return e ? [{ ...e, sig: s.signature, time: (s.blockTime ?? 0) * 1000 }] : [];
  });
  evCache = { at: Date.now(), data };
  return data;
}
