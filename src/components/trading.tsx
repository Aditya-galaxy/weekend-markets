"use client";

// Trading with a burner wallet: each visitor gets a devnet keypair in the browser, funded by the pm-AMM faucet
// with test USDC, so a trade is one tap with no wallet install. Devnet only; nothing here has real value.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Connection, PublicKey, type Keypair } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import type { PmAmmClient, SwapDirection } from "@pm-amm/sdk";
import { createBurnerClient, ensureFunded, exportBurner, fundBurner, getBalances, loadOrCreateBurner, type Balances } from "@/lib/pm/burner";
import { minOutput, quoteSwap } from "@/lib/pm/helpers";
import { DEVNET_RPC, explorerAccount, explorerTx } from "@/lib/pm/config";
import type { ChainMarket } from "@/lib/weekend";

export type Position = { yes: number; no: number };
type Toast = { kind: "ok" | "err" | "info"; text: string; sig?: string };

type Ctx = {
  ready: boolean;
  wallet: PublicKey | null;
  balances: Balances | null;
  positions: Record<string, Position>;
  markets: ChainMarket[];
  amount: number;
  setAmount: (n: number) => void;
  busy: string | null;
  toast: Toast | null;
  trade: (m: ChainMarket, dir: SwapDirection, amountRaw: number) => Promise<void>;
  claim: (m: ChainMarket) => Promise<void>;
  faucet: () => Promise<void>;
};

const TradingCtx = createContext<Ctx | null>(null);
export const useTrading = () => {
  const c = useContext(TradingCtx);
  if (!c) throw new Error("useTrading outside TradingProvider");
  return c;
};

const tokenAmount = (data: Buffer | Uint8Array | undefined) => {
  if (!data || data.length < 72) return 0;
  // SPL token account: amount is a little-endian u64 at byte 64.
  const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
  return Number(new DataView(u8.buffer, u8.byteOffset, u8.byteLength).getBigUint64(64, true)) / 1e6;
};

export function TradingProvider({ initial, children }: { initial: ChainMarket[]; children: React.ReactNode }) {
  const connection = useMemo(() => new Connection(DEVNET_RPC, "confirmed"), []);
  const kpRef = useRef<Keypair | null>(null);
  const clientRef = useRef<PmAmmClient | null>(null);
  const [wallet, setWallet] = useState<PublicKey | null>(null);
  const [ready, setReady] = useState(false);
  const [balances, setBalances] = useState<Balances | null>(null);
  const [positions, setPositions] = useState<Record<string, Position>>({});
  const [markets, setMarkets] = useState(initial);
  const marketsRef = useRef(initial);
  const [amount, setAmount] = useState(25);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);

  const refresh = useCallback(async () => {
    const kp = kpRef.current;
    const [res] = await Promise.all([fetch("/api/markets").then((r) => (r.ok ? r.json() : null)).catch(() => null)]);
    const list: ChainMarket[] = res?.markets ?? marketsRef.current;
    if (res?.markets) {
      marketsRef.current = res.markets;
      setMarkets(res.markets);
    }
    if (!kp) return;
    const owner = kp.publicKey;
    const atas = list.flatMap((m) => [
      getAssociatedTokenAddressSync(new PublicKey(m.yesMint), owner),
      getAssociatedTokenAddressSync(new PublicKey(m.noMint), owner),
    ]);
    const [bal, infos] = await Promise.all([
      getBalances(connection, owner).catch(() => null),
      atas.length ? connection.getMultipleAccountsInfo(atas).catch(() => null) : Promise.resolve([]),
    ]);
    if (bal) setBalances(bal);
    if (infos) {
      const pos: Record<string, Position> = {};
      list.forEach((m, i) => (pos[m.pda] = { yes: tokenAmount(infos[2 * i]?.data), no: tokenAmount(infos[2 * i + 1]?.data) }));
      setPositions(pos);
    }
  }, [connection]);

  // Create (or load) the burner and fund it on first visit.
  useEffect(() => {
    const kp = loadOrCreateBurner();
    kpRef.current = kp;
    clientRef.current = createBurnerClient(connection, kp);
    setWallet(kp.publicKey);
    (async () => {
      const { balances: b0, fund } = await ensureFunded(connection, kp.publicKey);
      let b = b0;
      if (b.sol < 0.004) {
        // The pm-AMM faucet only sometimes drips SOL; our sponsor covers fees.
        await fetch("/api/gas", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: kp.publicKey.toBase58() }) }).catch(() => null);
        b = await getBalances(connection, kp.publicKey).catch(() => b0);
      }
      setBalances(b);
      if (fund && !fund.funded) setToast({ kind: "info", text: `Faucet: ${fund.reason}` });
      if (fund?.funded) setToast({ kind: "ok", text: `Your test wallet got ${fund.usdc} test USDC.`, sig: fund.signature });
      setReady(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection]);

  // Poll every 20 s while the tab is visible (the public devnet RPC rate-limits).
  useEffect(() => {
    if (!ready) return;
    refresh();
    const id = setInterval(() => document.visibilityState === "visible" && refresh(), 20_000);
    return () => clearInterval(id);
  }, [ready, refresh]);

  const run = useCallback(
    async (key: string, label: string, fn: (c: PmAmmClient) => Promise<string>) => {
      const c = clientRef.current;
      if (!c) return;
      setBusy(key);
      setToast({ kind: "info", text: `${label}…` });
      try {
        const sig = await fn(c);
        setToast({ kind: "ok", text: `${label}: done.`, sig });
        await refresh();
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setToast({ kind: "err", text: `${label} failed: ${msg.slice(0, 160)}` });
      } finally {
        setBusy(null);
      }
    },
    [refresh],
  );

  const trade = useCallback(
    (m: ChainMarket, dir: SwapDirection, amountRaw: number) => {
      const verb = { usdcToYes: `Buy HIGHER on ${m.ticker}`, usdcToNo: `Buy LOWER on ${m.ticker}`, yesToUsdc: `Sell HIGHER on ${m.ticker}`, noToUsdc: `Sell LOWER on ${m.ticker}`, yesToNo: "Switch", noToYes: "Switch" }[dir];
      return run(`${m.pda}:${dir}`, verb, async (c) => {
        const pda = new PublicKey(m.pda);
        const account = await c.fetchMarket(pda);
        if (!account) throw new Error("market not found");
        const q = quoteSwap(account, dir, amountRaw);
        return c.send.swap(pda, dir, amountRaw, minOutput(q));
      });
    },
    [run],
  );

  const claim = useCallback(
    (m: ChainMarket) => run(`${m.pda}:claim`, `Claim ${m.ticker} winnings`, (c) => c.send.claimWinnings(new PublicKey(m.pda))),
    [run],
  );

  const faucet = useCallback(async () => {
    const kp = kpRef.current;
    if (!kp) return;
    setBusy("faucet");
    const r = await fundBurner(connection, kp.publicKey);
    setToast(r.funded ? { kind: "ok", text: `+${r.usdc} test USDC`, sig: r.signature } : { kind: "info", text: `Faucet: ${r.reason}` });
    setBusy(null);
    refresh();
  }, [connection, refresh]);

  const value: Ctx = { ready, wallet, balances, positions, markets, amount, setAmount, busy, toast, trade, claim, faucet };
  return <TradingCtx.Provider value={value}>{children}</TradingCtx.Provider>;
}

export function WalletBar() {
  const { wallet, balances, ready, faucet, busy, amount, setAmount, toast } = useTrading();
  const [shown, setShown] = useState(false);
  return (
    <div className="mb-4 rounded-lg border border-line bg-panel px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="text-muted">Your test wallet</span>
        {wallet ? (
          <a href={explorerAccount(wallet.toBase58())} target="_blank" rel="noreferrer" className="num text-accent hover:underline">
            {wallet.toBase58().slice(0, 4)}…{wallet.toBase58().slice(-4)}
          </a>
        ) : (
          <span className="text-muted">creating…</span>
        )}
        <span className="num">{balances ? `${balances.usdc.toLocaleString("en-US", { maximumFractionDigits: 2 })} test USDC` : ready ? "—" : "funding…"}</span>
        <button onClick={faucet} disabled={busy !== null} className="text-xs text-muted underline hover:text-ink disabled:opacity-50">+1,000 from faucet</button>
        <span className="ml-auto flex items-center gap-1 text-xs text-muted">
          Stake
          {[10, 25, 100].map((n) => (
            <button key={n} onClick={() => setAmount(n)} className={`num rounded px-2 py-1 ${amount === n ? "bg-ink text-bg" : "border border-line hover:text-ink"}`}>
              {n}
            </button>
          ))}
        </span>
        <button onClick={() => setShown((s) => !s)} className="text-xs text-muted underline hover:text-ink">key</button>
      </div>
      {shown && (
        <p className="mt-2 break-all text-xs text-muted">
          Devnet-only key, kept in this browser. Import it into Phantom (devnet) to keep your positions:{" "}
          <span className="num select-all">{exportBurner("weekend-markets-burner")}</span>
        </p>
      )}
      {toast && (
        <p className={`mt-2 text-xs ${toast.kind === "err" ? "text-down" : toast.kind === "ok" ? "text-up" : "text-muted"}`}>
          {toast.text}{" "}
          {toast.sig && (
            <a href={explorerTx(toast.sig)} target="_blank" rel="noreferrer" className="underline">
              view on Solscan ↗
            </a>
          )}
        </p>
      )}
    </div>
  );
}
