import "server-only";

// Real share prices. Yahoo's chart endpoint needs no key; it is unofficial, so it lives behind this one
// function and can be swapped for Finnhub/Alpaca without touching the rest of the app.
export type Session = { date: string; open: number; close: number };
export type StockQuote = { ticker: string; name: string; last: number; sessions: Session[] };

export async function stockHistory(ticker: string): Promise<StockQuote | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=3mo`;
  const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!res.ok) return null;
  const json = await res.json();
  const r = json?.chart?.result?.[0];
  if (!r || !["EQUITY", "ETF"].includes(r.meta?.instrumentType)) return null;
  const q = r.indicators.quote[0];
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
  const sessions: Session[] = [];
  (r.timestamp as number[]).forEach((t, i) => {
    if (q.open[i] && q.close[i]) sessions.push({ date: fmt.format(new Date(t * 1000)), open: q.open[i], close: q.close[i] });
  });
  // Yahoo's last daily bar can be the live session; keep it, callers decide what is final.
  return { ticker, name: r.meta.longName ?? r.meta.shortName ?? ticker, last: r.meta.regularMarketPrice, sessions };
}
