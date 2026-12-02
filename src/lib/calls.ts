import "server-only";
import { cacheLife } from "next/cache";
import { readCalls, type Direction, type OnchainCall } from "./solana";
import { stockHistory } from "./yahoo";
import { openOf } from "./market";

export type GradedCall = OnchainCall & { result: "right" | "wrong" | "pending"; actual: number | null };
export type Player = { wallet: string; right: number; graded: number; pending: number };
export type CallsBoard = {
  asOf: number;
  calls: GradedCall[];
  players: Player[];
  /** Open (ungraded) calls per ticker and direction, for the crowd split. */
  crowd: Record<string, Record<Direction, number>>;
};

/** Reads every call from Solana and grades it against the real open. One call per wallet, stock and session counts (the first). */
export async function getCallsBoard(): Promise<CallsBoard> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 600 });
  const raw = await readCalls().catch((e) => {
    console.error("readCalls", e);
    return [] as OnchainCall[];
  });

  const seen = new Set<string>();
  const firsts = [...raw].sort((a, b) => a.time - b.time).filter((c) => {
    const k = `${c.wallet}:${c.ticker}:${c.session}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const tickers = [...new Set(firsts.map((c) => c.ticker))];
  const histories = new Map(await Promise.all(tickers.map(async (t) => [t, await stockHistory(t).catch(() => null)] as const)));

  const calls: GradedCall[] = firsts.map((c) => {
    const s = histories.get(c.ticker)?.sessions ?? [];
    const i = s.findIndex((x) => x.date === c.session);
    // A call made after that session opened is graded wrong (the Blink refuses them, but anyone can write a memo).
    const beforeOpen = c.time < openOf(c.session).getTime();
    if (i <= 0) return { ...c, result: "pending", actual: null };
    const actual = s[i].open / s[i - 1].close - 1;
    const right = (actual > 0 && c.dir === "up") || (actual < 0 && c.dir === "down");
    return { ...c, actual, result: beforeOpen && right ? "right" : "wrong" };
  });

  const players = new Map<string, Player>();
  const crowd: CallsBoard["crowd"] = {};
  for (const c of calls) {
    const p = players.get(c.wallet) ?? { wallet: c.wallet, right: 0, graded: 0, pending: 0 };
    if (c.result === "pending") {
      p.pending++;
      crowd[c.ticker] ??= { up: 0, down: 0 };
      crowd[c.ticker][c.dir]++;
    } else {
      p.graded++;
      if (c.result === "right") p.right++;
    }
    players.set(c.wallet, p);
  }
  return {
    asOf: Date.now(),
    calls: calls.sort((a, b) => b.time - a.time),
    players: [...players.values()].sort((a, b) => b.right - a.right || a.graded - b.graded),
    crowd,
  };
}
