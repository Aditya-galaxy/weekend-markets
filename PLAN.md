# Weekend Markets: build plan

Solana Foundation **Perps & Prediction Markets** hackathon. Due **Tue 8 Dec 2026, 4:00pm ET** (9 Dec 02:30 IST).
Aim: done 7 Dec. Optional $1K PREDICT Spark bounty (pm-AMM must be core).

## One line

Wall Street shuts for 65 hours every weekend. Weekend Markets opens one higher/lower market per stock at Friday's
close, seeds it with Monday Open's forecast, lets anyone trade it with test USDC on Solana devnet, and settles it at
Monday's real open.

## What is reused vs new

- **Reused (Monday Open core, shared with the Long Tail entry):** `src/lib/{coingecko,yahoo,market,data,treasury,forecast}.ts`,
  the forecast board and scorecard. Built 1-2 Dec in `~/Agent/long-tail`.
- **New for this entry:** everything under prediction markets: fair-odds model, market keeper (create + resolve),
  pm-AMM integration, trading UI with burner wallets, the trade Blink, results page (model vs market vs outcome).

## Design

- **Market:** "TSLA opens above $412.35 on 2026-12-07". YES if Monday's official open > Friday's close. Ties are NO.
- **Engine:** Predict's pm-AMM (Paradigm dynamic pm-AMM), program `GV1FM…N16y` on devnet, mock USDC collateral.
  Why it fits: the pm-AMM assumes the outcome is "a score that random-walks ends above zero" (price minus strike)
  and withdraws liquidity as √(T−t) to a fixed deadline. A weekend gap market is exactly that: the score is the
  token's move since Friday's close, the deadline is 9:30 ET Monday.
- **Starting odds:** P(open > close) = Φ(μ/σ). μ = Monday Open's implied move; σ² = residual variance of past
  forecasts + variance of the weekend move still to come. Clamped to 1-99% (program limit).
- **Lifecycle (keeper, idempotent, runs every 15 min Fri-Mon):**
  1. Friday close +5 min: create markets for the most liquid stocks (≤14), 100 mUSDC liquidity each, `endTs` = Monday 9:30 ET.
  2. Weekend: users trade on the site (burner wallet, one tap) or through the Blink (Phantom on devnet, X, dial.to).
  3. After the open: read the official open, resolve YES/NO, and write the evidence (close, open, source) as a memo in the same transaction.
- **No database:** markets are found on-chain by authority + name; positions from token accounts.

## Pages

- `/` live weekend markets: model odds vs market odds, buy Higher/Lower, countdown to the open.
- `/m/[ticker]` one market: odds, your position, claim, Blink.
- `/results` past weekends: start odds, final market odds, model, outcome, Brier score (crowd vs model).
- `/forecast`, `/scorecard`: Monday Open (shared).

## Days

| Day | Work |
|---|---|
| Wed 2 Dec | Plan, repo, SDK on devnet, keeper create/resolve with practice markets |
| Thu 3 Dec | Trading UI (burner), Blink, results page |
| Fri 4 Dec | Deploy, keeper scheduled; first real markets at 16:05 ET (Sat 02:35 IST) |
| Sat-Sun 5-6 Dec | Trade the live weekend, record demo video, README |
| Mon 7 Dec | Markets resolve at 9:30 ET (20:00 IST); results page shows the first real weekend; submission text |
| Tue 8 Dec | Buffer; submit before 16:00 ET |

## Guardrails

Devnet and mock USDC only. CoinGecko key server-side only. Builder keypair (devnet) never committed.
Cloud Run min-instances stays 0.
