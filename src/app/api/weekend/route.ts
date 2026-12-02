import { connection } from "next/server";
import { getChainMarkets, getWeekend } from "@/lib/weekend";

// Public JSON used by the keeper and the trading page: forecasts with fair odds, grades, and on-chain markets.
// Contains no keys: CoinGecko is called on the server and only derived numbers leave it.
export async function GET() {
  await connection();
  const [weekend, markets] = await Promise.all([getWeekend(), getChainMarkets().catch(() => [])]);
  return Response.json({ ...weekend, markets }, { headers: { "cache-control": "no-store" } });
}
