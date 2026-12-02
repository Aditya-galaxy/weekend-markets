# Weekend Markets

**Wall Street is shut. Trade the open.**

The US stock market closes at 4pm New York time on Friday and stays shut for 65 hours. News keeps happening: tariffs,
earnings leaks, a 6% bitcoin move on Saturday night. Anyone who wants to act on it has to wait until Monday.

Weekend Markets opens a prediction market for each stock at Friday's close: **"Will TSLA open above $424.46 on
Monday?"** The starting odds come from the tokenized stocks and crypto that keep trading on Solana all weekend.
A pm-AMM keeps every market tradable until the opening bell, and each one settles at Monday's real 9:30am open,
with the evidence written on-chain.

> **Devnet only, test USDC only.** Markets run on Solana devnet with Predict's mock USDC, which has no value.
> Nothing here is real money, investment advice or an offer to trade securities.

Built for the Solana Foundation **Perps & Prediction Markets** hackathon (Dec 2026). Also entered for the
**PREDICT pm-AMM** bounty, because the pm-AMM is the engine every market runs on.

| | |
|---|---|
| Live demo | https://weekend-markets-761390104675.us-central1.run.app |
| Blink (any stock, e.g. TSLA) | [open in dial.to](https://dial.to/?action=solana-action:https://weekend-markets-761390104675.us-central1.run.app/api/actions/trade/TSLA&cluster=devnet) |
| Keeper runs (public logs) | [GitHub Actions](https://github.com/Aditya-galaxy/weekend-markets/actions/workflows/keeper.yml) |
| Demo video | *(link)* |
| Keeper wallet (creates and settles every market) | [`2gGaDF…Z6D7`](https://solscan.io/account/2gGaDFR3wUDBnPVkF2oVbaU9aqyJPeczFSvAkEj1Z6D7?cluster=devnet) |
| Market engine | Predict pm-AMM, program [`GV1FM…N16y`](https://solscan.io/account/GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y?cluster=devnet) |

## Built on Monday Open: what is new here

Weekend Markets shares its core with **Monday Open**, my entry for the CoinGecko *Long Tail* hackathon, which
forecasts the next US open from weekend moves on Solana and grades every forecast. Both projects were started on
1 Dec 2026, and this repo was forked from Monday Open at commit `e1ea9bd` (the last Monday Open commit in this history).

**Shared Monday Open core (built 1–2 Dec, also in the Long Tail entry):** `src/lib/{coingecko,yahoo,market,data,treasury,forecast}.ts`
and the `/forecast` and `/scorecard` pages. They find every stock with a liquid tokenized version on Solana and price it
from its deepest DEX pool. They also cover crypto-treasury stocks, priced from the BTC/ETH/SOL they hold. From these,
they forecast the open and back-test each forecast.

**New in this entry (built during the hackathon), all about trading:**

- **Fair-odds model** (`src/lib/odds.ts`): turns the forecast into P(open > close), using each stock's past
  forecast error and how much of the weekend is still to come.
- **Market keeper** (`scripts/keeper.cjs`, `.github/workflows/keeper.yml`): opens one pm-AMM market per stock at Friday's
  close, seeded at the model's odds and closing at the 9:30 ET open. It deepens liquidity as the faucet allows,
  then settles each market from the official open with an on-chain evidence memo.
- **One-tap trading** (`/`, `/m/[ticker]`): every visitor gets a funded devnet test wallet in the browser and can buy
  HIGHER or LOWER, sell, and claim winnings without installing anything. A gas drip covers fees.
- **Trade Blink** (`/api/actions/trade/[ticker]`): the same market as a Solana Action, so it can be traded from
  Phantom/Solflare on devnet, dial.to or a post on X. It has buttons for higher/lower, a custom amount, a test-USDC
  top-up and claim-after-settlement.
- **Results** (`/results`): every settled market read back from Solana, with Brier scores comparing the starting
  odds, the traders' final odds and the model.
- Monday Open's memo-only "call the open" Blink is removed here; the Long Tail entry keeps it.

## How a weekend runs

```
Fri 16:00 ET   US close
Fri 16:05      keeper: "TSLA opens above 424.46 on 2026-12-07", seeded at the model's odds, 80 test USDC of liquidity
Fri–Sun        people trade HIGHER / LOWER on the site or through the Blink; the model's odds update live next to the market's
                 keeper tops each market up to 300 test USDC as the faucet allows
Mon 09:30      trading stops (market endTs = the open)
Mon 09:45      keeper reads the official open and resolves YES/NO, writing the evidence in the same transaction:
                 weekend-markets:v1:resolve:TSLA:2026-12-07:close=424.46:open=419.10:NO:start=0.412:mkt=0.318:model=0.297:src=yahoo
Mon onward     winners claim 1 test USDC per share; /results scores starting odds vs traders vs model
```

There is no database. Markets are found on-chain by their authority (the keeper) and their name, positions come from
token accounts, and results come from the keeper's own memos.

## Why the pm-AMM

Predict's pm-AMM implements Paradigm's pm-AMM (Moallemi & Robinson, 2024). It assumes the outcome is decided by
whether a score that moves like a random walk ends above zero at a deadline, and it prices YES at Φ(Z / σ√(T−t)).

A weekend gap market fits that model almost exactly:

- **The score is the price minus the strike.** Here it is the stock's gap from Friday's close, and it moves all weekend
  as the tokenized stock and the crypto move on Solana.
- **The deadline is fixed:** 9:30am ET Monday. The **dynamic** pm-AMM shrinks liquidity as √(T−t), so LPs aren't
  wiped out by the last-minute volatility that a constant-product or LMSR pool would suffer just before the open.
- **The starting odds use the same model as the AMM.** The keeper seeds each market with
  `initialPriceBps = Φ(μ/σ)`, where μ is Monday Open's forecast move and σ is its residual error plus the weekend still
  to come. The market and the model speak the same Gaussian language, so the gap between them reads as real
  disagreement rather than a mismatch between pricing curves.
- **Liquidity bootstraps itself.** An order book would need market makers on a Saturday. The AMM always quotes, and
  the keeper is its only LP.

## Why Solana

- The information comes from Solana. Tokenized stocks (xStocks, Ondo, Backpack) trade in Solana DEX pools around
  the clock, and that is what the model reads.
- Weekend trades need to be instant and nearly free: hundreds of small trades in a few seconds each.
- Blinks put the market where the weekend conversation happens, in a post on X, with no app to install.

## The fair-odds model

`P(open > close) = Φ( μ / √(σ_res² + f · σ_move²) )`, clamped to 1–99% (the program's limit).

- **μ**: Monday Open's implied move. For stocks with a Solana token it is the token's move since the close; for
  crypto-treasury stocks it is the move of the coin they hold.
- **σ_res²**: the forecast's mean squared error on past weekends for that stock, shrunk toward the pooled value
  (5 pseudo-weekends), so that three weekends don't decide it alone.
- **σ_move² · f**: the typical size of the weekend move, times the share of the information window still to come
  (1 at Friday's close, 0 at Sunday 8pm ET, when 24/5 brokers reopen US stocks).

At Friday's close the model usually says close to 50%, which is honest. On a weekend when bitcoin falls 5%, it
says strongly LOWER for Strategy and the other treasury stocks. The site shows the model next to the market so
traders can see where they disagree with it.

## Run it

Requires Node 20+.

```bash
git clone <this repo> && cd weekend-markets
npm install
cp .env.example .env   # add your CoinGecko API key (server-side only)
npm run dev            # http://localhost:3000
```

| Variable | Required | |
|---|---|---|
| `COINGECKO_API_KEY` | yes | CoinGecko Pro/Analyst key for the Monday Open forecasts. Only the server uses it. |
| `SITE_URL` | for deploys | Public URL, for share images and Blink links |
| `SPONSOR_KEYPAIR` | optional | Devnet-only keypair (JSON array) that drips 0.01 devnet SOL to test wallets for fees |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | optional | Your own devnet RPC; the public one rate-limits |
| `NEXT_PUBLIC_WM_AUTHORITY` | optional | The keeper's public key, if you run your own keeper |

Run the keeper (one pass; schedule it every 15 minutes from Friday to Monday):

```bash
solana-keygen new -o .keys/builder-devnet.json        # devnet only, gitignored
APP_URL=http://localhost:3000 node scripts/keeper.cjs
APP_URL=http://localhost:3000 node scripts/keeper.cjs --test   # also creates short weekday "test" markets
```

In CI the keypair comes from the `BUILDER_KEYPAIR` secret and the site URL from the `APP_URL` variable (see
`.github/workflows/keeper.yml`).

## Stack and sources

- Next.js 16 (App Router, Cache Components), Tailwind
- Predict pm-AMM program and `@pm-amm/sdk` (MIT). `src/lib/pm/helpers.ts` and `src/lib/pm/burner.ts` are copied
  from Predict's builder kit, with attribution in each file.
- `@solana/web3.js`, `@anchor-lang/core`, `@solana/spl-token`; Solana Actions spec 2.4 for the Blink
- Data: CoinGecko API (tokenized-stock pools, hourly OHLCV, public treasuries, coin prices); Yahoo Finance's public
  chart endpoint for official US opens and closes. **Data by Coingecko API.**

## Known limits

- **Resolution is trusted.** The keeper's key is the market authority. The evidence (close, open, source) is public
  in the resolving transaction and anyone can check it against the exchange's open, but no oracle or dispute window
  enforces it. A Pyth equity feed plus a challenge period is the natural next step.
- **Devnet and test USDC.** That was deliberate: real-money markets on securities need licensing.
- **Liquidity is thin.** Each market holds up to 300 test USDC, limited by the faucet's 1,000 an hour, so large
  trades move the price a lot.
- **Swaps carry Predict's 2% fee** on the USDC leg; it goes to Predict's DAO and to the market creator (the keeper).
- **Yahoo's daily bars are unofficial.** The source is isolated in one function so it can be swapped for a licensed feed.
