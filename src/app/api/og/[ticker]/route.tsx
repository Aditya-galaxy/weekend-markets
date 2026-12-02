import { ImageResponse } from "next/og";
import { getForecasts } from "@/lib/forecast";
import { pct, usd } from "@/lib/format";

// Square card for the Blink: ticker, Friday close, and what Solana says it will open at.
export async function GET(_req: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = (await params).ticker.toUpperCase();
  const f = (await getForecasts()).get(ticker);
  const move = f?.move ?? null;
  const color = move === null ? "#8b909c" : move >= 0 ? "#34c38f" : "#ef6a55";

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0d0f13", color: "#e8e9ec", padding: 64, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", fontSize: 32, color: "#8b909c" }}>Monday Open</div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 140, fontWeight: 700, letterSpacing: -4 }}>{ticker}</div>
          <div style={{ fontSize: 34, color: "#8b909c", marginTop: 8 }}>{`Closed ${usd(f?.close ?? null)}`}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 30, color: "#8b909c" }}>Solana says it opens</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 24 }}>
            <div style={{ fontSize: 96, fontWeight: 700, color }}>{pct(move)}</div>
            <div style={{ fontSize: 44 }}>{usd(f?.impliedOpen ?? null)}</div>
          </div>
          <div style={{ fontSize: 22, color: "#8b909c", marginTop: 12 }}>{f ? `from ${f.via} · Data by Coingecko API` : "Data by Coingecko API"}</div>
        </div>
      </div>
    ),
    { width: 800, height: 800, headers: { "Access-Control-Allow-Origin": "*" } },
  );
}
