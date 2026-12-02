import { connection } from "next/server";
import { ImageResponse } from "next/og";
import { getChainMarkets, getWeekend } from "@/lib/weekend";
import { usd } from "@/lib/format";

// Square card for the Blink: the question, the market's odds and the model's.
export async function GET(_req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  await connection();
  const ticker = (await params).ticker.toUpperCase();
  const [markets, w] = await Promise.all([getChainMarkets().catch(() => []), getWeekend().catch(() => null)]);
  const now = Date.now() / 1000;
  const mine = markets.filter((m) => m.ticker === ticker);
  const m = mine.find((x) => !x.resolved && x.endTs > now && !x.test) ?? mine.find((x) => !x.resolved && x.endTs > now) ?? mine[0];
  const s = w?.stocks.find((x) => x.ticker === ticker);
  const strike = m?.strike ?? s?.close ?? null;
  const yes = m ? Math.round(m.price * 100) : null;
  const model = s?.fair != null ? Math.round(s.fair * 100) : null;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0d0f13", color: "#e8e9ec", padding: 64, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 30, color: "#8b909c" }}>
          <span>Weekend Markets</span>
          <span>devnet · test USDC</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 40, color: "#8b909c" }}>{`Will it open above ${usd(strike)}?`}</div>
          <div style={{ fontSize: 150, fontWeight: 700, letterSpacing: -4 }}>{ticker}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "flex", height: 28, width: "100%", borderRadius: 14, overflow: "hidden", background: "#ef6a55" }}>
            <div style={{ width: `${yes ?? 50}%`, background: "#34c38f" }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 44, fontWeight: 700 }}>
            <span style={{ color: "#34c38f" }}>{`Higher ${yes ?? "—"}%`}</span>
            <span style={{ color: "#ef6a55" }}>{`Lower ${yes === null ? "—" : 100 - yes}%`}</span>
          </div>
          <div style={{ fontSize: 26, color: "#8b909c" }}>{model !== null ? `Monday Open's model: ${model}% higher · Data by Coingecko API` : "Data by Coingecko API"}</div>
        </div>
      </div>
    ),
    { width: 800, height: 800, headers: { "Access-Control-Allow-Origin": "*" } },
  );
}
