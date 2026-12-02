import "server-only";
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  isAddress,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  signature,
  type Address,
} from "@solana/kit";
import { getAddMemoInstruction } from "@solana-program/memo";
import { getTransferSolInstruction } from "@solana-program/system";

/**
 * Calls are stored on Solana itself, no database: each one is a memo transaction that also lists this
 * reference address (read-only), so every call can be found with getSignaturesForAddress(REFERENCE).
 * Nobody holds a key for it; it is just a tag.
 */
export const REFERENCE = address(process.env.MONDAY_OPEN_REFERENCE ?? "5wMBET9TJXsv4voXUHpZrCaVYZqc5gk7jc2gWEozveTp");
export const RPC_URL = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
export const CLUSTER = RPC_URL.includes("devnet") ? "devnet" : "mainnet";
/** CAIP-2 chain id for the Actions X-Blockchain-Ids header. */
export const CHAIN_ID =
  CLUSTER === "devnet" ? "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1" : "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";

const rpc = () => createSolanaRpc(RPC_URL);
/** The standard SPL Memo program; RPC nodes index its memos into getSignaturesForAddress results. */
const MEMO_PROGRAM = address("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export type Direction = "up" | "down";
const PREFIX = "monday-open:v1";
export const memoFor = (ticker: string, dir: Direction, session: string) => `${PREFIX}:${ticker}:${dir}:${session}`;

export function parseMemo(text: string): { ticker: string; dir: Direction; session: string } | null {
  // Explorers/RPC prefix memos with a length, e.g. "[38] monday-open:v1:TSLA:up:2026-12-07".
  const m = text.match(/monday-open:v1:([A-Z0-9-]{1,10}):(up|down):(\d{4}-\d{2}-\d{2})/);
  return m ? { ticker: m[1], dir: m[2] as Direction, session: m[3] } : null;
}

export const validAccount = (a: unknown): a is string => typeof a === "string" && isAddress(a);

/** Unsigned transaction for the caller's wallet to sign: a memo with the call, plus a 0 SOL self-transfer carrying the reference tag. */
export async function buildCallTransaction(account: string, memo: string): Promise<string> {
  const payer = address(account);
  const signer = createNoopSigner(payer);
  const { value: blockhash } = await rpc().getLatestBlockhash({ commitment: "confirmed" }).send();

  const tag = getTransferSolInstruction({ source: signer, destination: payer, amount: BigInt(0) });
  const tagged = { ...tag, accounts: [...tag.accounts, { address: REFERENCE, role: AccountRole.READONLY }] };
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions([getAddMemoInstruction({ memo, signers: [signer] }, { programAddress: MEMO_PROGRAM }), tagged], m),
  );
  return getBase64EncodedWireTransaction(compileTransaction(message));
}

export type OnchainCall = { sig: string; wallet: string; ticker: string; dir: Direction; session: string; time: number };

/** Every call made through the Blink, newest first, read straight from Solana. */
export async function readCalls(limit = 300): Promise<OnchainCall[]> {
  const sigs = await rpc().getSignaturesForAddress(REFERENCE, { limit }).send();
  const out: OnchainCall[] = [];
  for (const s of sigs) {
    if (s.err || !s.memo) continue;
    const call = parseMemo(s.memo);
    if (!call) continue;
    const tx = await rpc()
      .getTransaction(signature(s.signature), { maxSupportedTransactionVersion: 0, encoding: "json" })
      .send()
      .catch(() => null);
    const wallet = tx?.transaction.message.accountKeys[0];
    if (!wallet) continue;
    out.push({ sig: s.signature, wallet: wallet as Address, time: Number(s.blockTime ?? 0) * 1000, ...call });
  }
  return out;
}

export const explorerTx = (sig: string) => `https://solscan.io/tx/${sig}${CLUSTER === "devnet" ? "?cluster=devnet" : ""}`;
