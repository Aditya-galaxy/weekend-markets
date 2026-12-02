import { connection } from "next/server";
import { getChainMarkets } from "@/lib/weekend";

/** Live market list for the trading page (chain reads only, cached 15 s on the server to spare the devnet RPC). */
export async function GET() {
  await connection();
  const markets = await getChainMarkets().catch(() => null);
  if (!markets) return Response.json({ error: "devnet RPC unavailable" }, { status: 503 });
  return Response.json({ asOf: Date.now(), markets }, { headers: { "cache-control": "no-store" } });
}
