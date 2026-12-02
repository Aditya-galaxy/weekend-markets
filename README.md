# Monday Open

**Wall Street is closed. Solana isn't.**

US stocks stop trading on Friday at 4pm New York time. Tokenized versions of those stocks (xStocks, Ondo, Backpack)
keep trading on Solana all weekend, and so do the BTC, ETH and SOL that crypto-treasury companies hold. Monday Open
turns those weekend moves into a forecast of where each stock will open, grades every past forecast in public, and
lets anyone make their own call on-chain through a Solana Blink.

Built for **Long Tail: a Coingecko API Hackathon on Solana** (Superteam × Coingecko), Analytics, Data & Media track.
All code was written from 1 Dec 2026 onwards.

## What it does

| Page | What you see |
|---|---|
| `/` Next open | Every US stock with a liquid tokenized version on Solana: last close, the token's move since, the implied open. Below it, 17 crypto-treasury companies (Strategy, BitMine, SharpLink, Forward Industries…) priced off the coin they hold, with a call strength. |
| `/scorecard` | Every past weekend: what the forecast said, how the stock actually opened, right or wrong. |
| `/call/[ticker]` | A share page and Blink for one stock: "Opens higher ↑ / Opens lower ↓". |
| `/calls` | Leaderboard read straight from Solana: every call, graded at the open. |

### Does it work?

Back-tested on 13 weekends (Sep to Nov 2026), direction measured on Monday gaps over 1%:

- **Tokenized stocks:** the token's weekend move called the direction about 3 times in 4 (the live scorecard shows the current count).
- **BTC-treasury stocks** (MSTR, XXI, ASST, CEPO, MARA, ABTC, CLSK, HUT): 59 of 66 right (89%).
- **ETH-treasury stocks** (BMNR, SBET, BTBT, BTCS, FGNX): 33 of 39 right (85%).
- **SOL-treasury stocks** (FWDI, DFDV, UPXI, HSDT): 23 of 36 right (64%), the weakest group.
- **Control**, big tech against BTC's move: 23 of 34 (68%). The treasury link is stronger than general risk mood.

When the coin moved more than 1.5% the calls were close to perfect; under about 0.5% they are a coin flip, so the
app labels each call strong, moderate or weak. The sample is small and stocks move together on the same weekend,
so treat these as evidence, not proof. Not investment advice.

The forecast only uses moves made **before Sunday 8pm New York time**, when 24/5 brokers start trading US stocks
again, so it only counts what was known on-chain first.

## How Coingecko API is used

Coingecko data is the core of every page. All calls run on the server (`src/lib/coingecko.ts`); the key never
reaches the browser.

| Endpoint | Used for |
|---|---|
| `/coins/markets?category=tokenized-stock` | The universe: 500 tokenized stocks and their volumes |
| `/coins/list?include_platform=true` | Each token's Solana mint address (227 have one) |
| `/onchain/networks/solana/tokens/{mint}/pools` | Every Solana pool for each token; the app prices off the deepest USDC/USDT/SOL pool |
| `/onchain/networks/solana/pools/{pool}/ohlcv/hour` | Hourly token prices: the price at Friday's close, Sunday 8pm and now |
| `/companies/public_treasury/{bitcoin,ethereum,solana}` | Which public companies hold BTC/ETH/SOL and how much |
| `/coins/{coin}/market_chart?days=90` | Hourly BTC, ETH and SOL prices for the treasury forecast |

Every screen that shows the data says **"Data by Coingecko API"**.

## How Solana is used

- **Tokenized-stock prices come from Solana DEX pools** (Raydium, Orca, Meteora…), via Coingecko's on-chain API.
- **The Blink is a Solana Action** (`src/app/api/actions/call/[ticker]/route.ts`, `/actions.json`). `GET` returns
  the buttons and the share card; `POST` returns a transaction for the caller's wallet to sign.
- **Calls live on Solana, with no database.** Each call is a transaction with an SPL Memo
  (`monday-open:v1:TSLA:up:2026-12-07`) plus a 0 SOL self-transfer that carries a fixed reference address as a
  read-only account. The caller pays only the network fee; nothing is bet.
- **The leaderboard reads the chain** (`src/lib/solana.ts`): `getSignaturesForAddress(reference)` finds every call,
  the memo gives the stock and direction, and the fee payer is the caller. Calls are graded against the real open.
- **Trade links** open the token on Jupiter.

## Run it

Requires Node 20+.

```bash
git clone <this repo> && cd long-tail
npm install
cp .env.example .env   # then put your Coingecko API key in .env
npm run dev            # http://localhost:3000
```

`.env` settings:

| Variable | Required | |
|---|---|---|
| `COINGECKO_API_KEY` | yes | A Coingecko Pro/Analyst key (the on-chain and treasury endpoints need it) |
| `SITE_URL` | for deploys | Public URL, used for share images |
| `SOLANA_RPC_URL` | no | Defaults to the public mainnet RPC; set a devnet URL to test on devnet |

The Blink needs a public URL to render in [dial.to](https://dial.to) or on X; locally you can call the Action API
directly:

```bash
curl http://localhost:3000/api/actions/call/TSLA
```

## Stack and sources

Next.js 16 (App Router, Cache Components), Tailwind, `@solana/kit`, `@solana-program/memo`, `@solana-program/system`.
Stock opens and closes come from Yahoo Finance's public chart endpoint (delayed, unofficial; isolated in
`src/lib/yahoo.ts` so it can be swapped). US market holidays are listed in `src/lib/market.ts`.

## Known limits

- The treasury list is hand-picked from Coingecko's holders: companies whose value is mostly crypto. Operating
  businesses such as Coinbase and Tesla are left out because their stock doesn't follow the coin.
- Some tokens don't track exactly one share (issuers fold dividends in over time). Forecasts use the token's
  *move*, so this doesn't affect them, but the token price itself isn't compared with the share price.
- Hourly data means the Friday-close and Sunday-8pm prices are the nearest full hour.
