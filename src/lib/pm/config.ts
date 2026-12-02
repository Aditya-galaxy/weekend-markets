// Weekend Markets runs on Predict's pm-AMM program, on Solana devnet, with mock USDC. No real money.
export const PROGRAM_ID = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";
export const USDC_MINT = "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"; // devnet mUSDC, 6 decimals
export const DEVNET_RPC = process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
export const DEVNET_CHAIN_ID = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
export const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";
/** The keeper's public key: it creates and resolves every Weekend Markets market. */
export const AUTHORITY = process.env.NEXT_PUBLIC_WM_AUTHORITY ?? "2gGaDFR3wUDBnPVkF2oVbaU9aqyJPeczFSvAkEj1Z6D7";

export const explorerTx = (sig: string) => `https://solscan.io/tx/${sig}?cluster=devnet`;
export const explorerAccount = (a: string) => `https://solscan.io/account/${a}?cluster=devnet`;

/** "TSLA opens above 412.35 on 2026-12-07" (+ " · test" for practice markets). Max 64 bytes on-chain. */
export const marketName = (ticker: string, strike: number, session: string, test = false) =>
  `${ticker} opens above ${strike.toFixed(2)} on ${session}${test ? " · test" : ""}`;

export type ParsedName = { ticker: string; strike: number; session: string; test: boolean };
export function parseName(name: string): ParsedName | null {
  const m = name.match(/^([A-Z0-9-]{1,10}) opens above (\d+\.\d{2}) on (\d{4}-\d{2}-\d{2})( · test)?$/);
  return m ? { ticker: m[1], strike: Number(m[2]), session: m[3], test: !!m[4] } : null;
}

/** Resolution evidence, written as a memo in the same transaction that resolves the market. */
export const RESOLVE_PREFIX = "weekend-markets:v1:resolve";
export type Evidence = {
  ticker: string; session: string; close: number; open: number; outcome: "YES" | "NO";
  start: number; market: number; model: number | null; src: string;
};
export const evidenceMemo = (e: Evidence) =>
  [RESOLVE_PREFIX, e.ticker, e.session, `close=${e.close.toFixed(2)}`, `open=${e.open.toFixed(2)}`, e.outcome,
    `start=${e.start.toFixed(3)}`, `mkt=${e.market.toFixed(3)}`, `model=${e.model === null ? "na" : e.model.toFixed(3)}`, `src=${e.src}`].join(":");
export function parseEvidence(text: string): Evidence | null {
  const m = text.match(/weekend-markets:v1:resolve:([A-Z0-9-]+):(\d{4}-\d{2}-\d{2}):close=([\d.]+):open=([\d.]+):(YES|NO):start=([\d.]+):mkt=([\d.]+):model=([\d.]+|na):src=([a-z0-9-]+)/);
  if (!m) return null;
  return { ticker: m[1], session: m[2], close: +m[3], open: +m[4], outcome: m[5] as "YES" | "NO", start: +m[6], market: +m[7], model: m[8] === "na" ? null : +m[8], src: m[9] };
}
