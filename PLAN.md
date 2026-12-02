# Premium tracker: build plan

Long Tail hackathon (Superteam × CoinGecko), **Analytics, Data & Media** track.
Submit by **15 Dec 2026, 23:59 UTC** (16 Dec 05:29 IST). Results 22 Dec.

## One line

Tokenized stocks trade on Solana around the clock; the real stock doesn't. This shows, live, how far each
token's price is above or below the real share, which Solana pool is cheapest, and how the gap behaves when
Wall Street is closed.

## What we checked on 2026-12-02 (with the real key)

- CoinGecko category `tokenized-stock`: 500 coins; **227 have a Solana address** (xStocks `…x`, Ondo `…on`,
  Backpack, others). Several issuers per stock (TSLA has xStock, Ondo and Backpack tokens).
- `/onchain/networks/solana/tokens/{addr}/pools`: TSLAx has **20 pools** (Raydium CLMM, Orca, Meteora, Byreal,
  Hadron, PumpSwap…), with prices from about $418 to $421. Pool OHLCV works.
- Real share price: **Pyth Hermes prices now return 401 without a key.** Yahoo's chart endpoint works with no key
  (unofficial; wrap it so it can be swapped for Finnhub/Alpaca).
- Pyth lists `Crypto.TSLAX/TSLA.RR`, a ratio feed. **Tokens may not be 1 share each** (dividend reinvestment
  multipliers). The premium must use each issuer's ratio, or the numbers will be wrong. Find the source for each issuer.

## Screens

1. **Board**: every stock with ≥1 Solana token. Columns: real price · market open/closed · best token
   price · premium/discount % · cheapest pool · 24h volume. Sort by the biggest gap. 
2. **Stock page** (e.g. TSLA): all issuers side by side (TSLAx vs TSLAon vs Backpack), all pools with
   price, depth and volume, plus a chart of premium % over 7 days with market-closed hours shaded. This is the demo shot.
3. **Weekend gap**: for each stock, how the token moved while the market was shut vs the Monday open.
   Did the token "predict" the open? (This is the original insight.)
4. **Buy on the cheapest pool**: Jupiter swap from a connected wallet (Phantom/Solflare). This is a Solana action.

Every data screen shows "Data by Coingecko API" (follow the attribution guide).

## Solana use (README section)

- Read each token's mint supply onchain (Solana RPC), shown as "$ of TSLA on Solana".
- Wallet connection plus a Jupiter swap routed to the cheapest pool.
- Optional: the user's holdings of tokenized stocks valued at the real share price vs the token price.

## Tech

- Next.js 16 (App Router, `src/`), Tailwind. **The CoinGecko key is only used in server routes**; the client never sees it.
- Cache CoinGecko responses (pools ~60s, categories ~1h) to stay within rate limits.
- `@solana/kit` or web3.js plus wallet-adapter; Jupiter swap API.
- Deploy on Vercel (or Firebase) so judges get a live link; README run steps work with only `COINGECKO_API_KEY`.

## Days (around Kiroween 5 Dec and QBOM 15 Dec)

| Day | Work |
|---|---|
| 2–3 Dec | Data layer: token ↔ stock mapping, ratio source, Yahoo wrapper, pools; Board v1 |
| 4–5 Dec | (Kiroween crunch, light day) Stock page plus pool table |
| 6–8 Dec | Premium history chart with closed-hours shading, weekend-gap view |
| 9–10 Dec | Wallet plus Jupiter swap, onchain supply |
| 11–12 Dec | Polish, attribution, README sections, deploy |
| 13–14 Dec | Demo video (<3 min), X post tagging @coingecko_api @superteam, submit |
| 15 Dec | Buffer only; aim to submit by 14 Dec |

## Submission checklist

- [ ] Runs end to end from the README; `.env.example` committed, no real keys anywhere in git history
- [ ] README: setup · "How Coingecko API is used" · "How Solana is used" · what's new (all built from 1 Dec)
- [ ] "Data by Coingecko API" on every data view
- [ ] Demo video under 3 min, public link
- [ ] X post tagging @coingecko_api and @superteam
- [ ] Submitted on Superteam Earn under the Analytics, Data & Media listing
