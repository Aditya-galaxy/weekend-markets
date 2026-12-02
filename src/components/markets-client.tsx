"use client";

import dynamic from "next/dynamic";
import type { ChainMarket } from "@/lib/weekend";
import type { StockInfo } from "./market-table";

// The Solana/Anchor client only runs in the browser (burner key in localStorage).
const Inner = dynamic(
  async () => {
    const [{ TradingProvider, WalletBar }, { MarketTable }] = await Promise.all([import("./trading"), import("./market-table")]);
    return function Markets({ initial, stocks }: { initial: ChainMarket[]; stocks: StockInfo[] }) {
      return (
        <TradingProvider initial={initial}>
          <WalletBar />
          <MarketTable stocks={stocks} />
        </TradingProvider>
      );
    };
  },
  { ssr: false, loading: () => <p className="text-muted">Setting up your test wallet…</p> },
);

export function MarketsClient(props: { initial: ChainMarket[]; stocks: StockInfo[] }) {
  return <Inner {...props} />;
}
