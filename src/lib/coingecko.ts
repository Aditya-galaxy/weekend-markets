import "server-only";

// All CoinGecko calls go through here. The key is read on the server only and never sent to the browser.
const BASE = "https://pro-api.coingecko.com/api/v3";

export async function cg<T>(path: string): Promise<T> {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error("COINGECKO_API_KEY is not set (see .env.example)");
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(BASE + path, { headers: { "x-cg-pro-api-key": key, accept: "application/json" } });
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      continue;
    }
    if (!res.ok) throw new Error(`CoinGecko ${res.status} on ${path.split("?")[0]}`);
    return (await res.json()) as T;
  }
  throw new Error(`CoinGecko rate limit on ${path.split("?")[0]}`);
}

export type MarketCoin = { id: string; symbol: string; name: string; image: string; total_volume: number | null };
export type CoinListEntry = { id: string; symbol: string; name: string; platforms: Record<string, string> };

export type Pool = {
  attributes: {
    address: string;
    name: string;
    reserve_in_usd: string | null;
    volume_usd: { h24: string | null };
    base_token_price_usd: string | null;
    quote_token_price_usd: string | null;
  };
  relationships: {
    base_token: { data: { id: string } };
    quote_token: { data: { id: string } };
    dex: { data: { id: string } };
  };
};

/** [unix seconds (candle start), open, high, low, close, volume] */
export type Candle = [number, number, number, number, number, number];

export const tokenizedStocks = (page: number) =>
  cg<MarketCoin[]>(`/coins/markets?vs_currency=usd&category=tokenized-stock&per_page=250&page=${page}`);

export const coinList = () => cg<CoinListEntry[]>(`/coins/list?include_platform=true`);

export const tokenPools = (mint: string) =>
  cg<{ data: Pool[] }>(`/onchain/networks/solana/tokens/${mint}/pools?page=1`).then((r) => r.data);

export type TreasuryCompany = {
  name: string;
  symbol: string; // e.g. "MSTR.US"
  total_holdings: number;
  total_entry_value_usd: number;
  total_current_value_usd: number;
};

export const publicTreasury = (coin: "bitcoin" | "ethereum" | "solana") =>
  cg<{ companies: TreasuryCompany[] }>(`/companies/public_treasury/${coin}`).then((r) => r.companies);

/** Hourly USD prices for the last 90 days: [unix ms, price], oldest first. */
export const coinHourly = (coin: string) =>
  cg<{ prices: [number, number][] }>(`/coins/${coin}/market_chart?vs_currency=usd&days=90`).then((r) => r.prices);

/** Hourly candles priced in USD for `mint`, newest first, up to 1000 hours (~41 days). */
export const hourlyCandles = (pool: string, mint: string) =>
  cg<{ data: { attributes: { ohlcv_list: Candle[] } } }>(
    `/onchain/networks/solana/pools/${pool}/ohlcv/hour?aggregate=1&limit=1000&currency=usd&token=${mint}`,
  ).then((r) => r.data.attributes.ohlcv_list);
