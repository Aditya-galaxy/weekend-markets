import { ComputeBudgetProgram, Connection, PublicKey, Transaction, type TransactionInstruction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import type { SwapDirection } from "@pm-amm/sdk";
import { getChainMarket, getChainMarkets, getWeekend, readClient, type ChainMarket } from "@/lib/weekend";
import { minOutput, quoteSwap } from "@/lib/pm/helpers";
import { DEVNET_CHAIN_ID, DEVNET_RPC, FAUCET_URL, USDC_MINT } from "@/lib/pm/config";
import { nyClock, nyDay } from "@/lib/format";

// Solana Action (what a Blink renders): GET describes the market and its buttons, POST returns a devnet
// transaction that the caller's wallet signs: a pm-AMM swap, a claim, or (type "post") a test-USDC top-up.
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids": DEVNET_CHAIN_ID,
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const fail = (message: string, status = 400) => json({ message }, status);
const pctP = (p: number) => `${Math.round(p * 100)}%`;

/** Public origin: behind Cloud Run, req.url is the container's 0.0.0.0:8080. */
const siteOrigin = (req: Request) => process.env.SITE_URL ?? new URL(req.url).origin;

type Ctx = { params: Promise<{ ticker: string }> };
export const OPTIONS = () => new Response(null, { headers: HEADERS });

/** The ticker's open market, else its most recent one. */
async function marketFor(ticker: string): Promise<ChainMarket | null> {
  const ms = (await getChainMarkets()).filter((m) => m.ticker === ticker);
  const now = Date.now() / 1000;
  const live = (m: ChainMarket) => !m.resolved && m.endTs > now;
  // Real markets first; weekday test markets only when nothing else is open.
  return ms.find((m) => live(m) && !m.test) ?? ms.find(live) ?? ms.find((m) => !m.test) ?? ms[0] ?? null;
}

export async function GET(req: Request, { params }: Ctx) {
  const ticker = (await params).ticker.toUpperCase();
  const origin = siteOrigin(req);
  const [m, w] = await Promise.all([marketFor(ticker), getWeekend().catch(() => null)]);
  const icon = `${origin}/api/og/${ticker}`;
  const base = `/api/actions/trade/${ticker}`;
  if (!m) {
    return json({
      type: "action", icon, label: "No market", disabled: true,
      title: `${ticker}: no weekend market yet`,
      description: "Weekend Markets opens one market per stock at Friday's close (4:00pm ET). Solana devnet, test USDC.",
    });
  }
  const live = !m.resolved && m.endTs > Date.now() / 1000;
  const fair = w?.stocks.find((s) => s.ticker === ticker)?.fair ?? null;
  const title = `Will ${ticker} open above $${m.strike.toFixed(2)} on ${nyDay(m.session)}?`;

  if (live) {
    return json({
      type: "action", icon, title, label: "Trade",
      description:
        `Market says ${pctP(m.price)} HIGHER${fair !== null ? `, Monday Open's model says ${pctP(fair)}` : ""}. ` +
        `A share pays 1 test USDC if you're right, settled at the open (${nyClock(m.endTs * 1000)}). ` +
        `Solana devnet, test USDC only: switch your wallet to devnet and get free test USDC below.`,
      links: {
        actions: [
          { type: "transaction", label: `Higher ↑ ${Math.round(m.price * 100)}¢`, href: `${base}?side=yes&amount=10` },
          { type: "transaction", label: `Lower ↓ ${Math.round((1 - m.price) * 100)}¢`, href: `${base}?side=no&amount=10` },
          {
            type: "transaction", label: "Buy", href: `${base}?side={side}&amount={amount}`,
            parameters: [
              { name: "side", label: "Side", type: "select", required: true, options: [{ label: "Higher ↑", value: "yes" }, { label: "Lower ↓", value: "no" }] },
              { name: "amount", label: "Test USDC", type: "number", required: true, min: 1, max: 500 },
            ],
          },
          { type: "post", label: "Get 1,000 test USDC", href: `${base}?faucet=1` },
        ],
      },
    });
  }
  const outcome = m.winner ? `It opened ${m.winner === "yes" ? "HIGHER" : "LOWER"}.` : "Waiting for the open to settle.";
  return json({
    type: "action", icon, title, label: "Claim",
    description: `${outcome} Holders of the winning side can claim 1 test USDC per share.`,
    disabled: !m.winner,
    links: { actions: [{ type: "transaction", label: "Claim winnings", href: `${base}?claim=1&market=${m.pda}` }] },
  });
}

export async function POST(req: Request, { params }: Ctx) {
  const ticker = (await params).ticker.toUpperCase();
  const url = new URL(req.url);
  const body = await req.json().catch(() => null);
  let account: PublicKey;
  try {
    account = new PublicKey(body?.account);
  } catch {
    return fail("Missing or invalid account");
  }

  // Test-USDC top-up: the pm-AMM devnet faucet (1,000 mUSDC, once an hour) plus our gas drip for fees.
  if (url.searchParams.get("faucet")) {
    const r = await fetch(FAUCET_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: account.toBase58(), role: "player" }) });
    const fb = await r.json().catch(() => ({}));
    await fetch(`${siteOrigin(req)}/api/gas`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: account.toBase58() }) }).catch(() => null);
    return json({ type: "post", message: r.ok ? `+${fb.amount ?? 1000} test USDC on devnet. Now pick a side.` : `Faucet: ${fb.error ?? r.status}` });
  }

  const connection = new Connection(DEVNET_RPC, "confirmed");
  const client = readClient();
  const claim = !!url.searchParams.get("claim");
  const m = claim ? await getChainMarket(url.searchParams.get("market") ?? "").catch(() => null) : null;
  const target = claim ? m?.view : await marketFor(ticker);
  if (!target || target.ticker !== ticker) return fail(`No ${ticker} market`, 404);
  const market = new PublicKey(target.pda);
  const yesMint = new PublicKey(target.yesMint), noMint = new PublicKey(target.noMint), usdc = new PublicKey(USDC_MINT);
  const atas: TransactionInstruction[] = [yesMint, noMint, usdc].map((mint) =>
    createAssociatedTokenAccountIdempotentInstruction(account, getAssociatedTokenAddressSync(mint, account), account, mint),
  );

  let ixs: TransactionInstruction[];
  let message: string;
  if (claim) {
    if (!target.winner) return fail("Not settled yet");
    ixs = [...atas, await client.ix.claimWinnings({ signer: account, market })];
    message = `Claimed your ${ticker} winnings in test USDC.`;
  } else {
    const side = url.searchParams.get("side");
    const amount = Number(url.searchParams.get("amount"));
    if (side !== "yes" && side !== "no") return fail("side must be yes or no");
    if (!Number.isFinite(amount) || amount < 1 || amount > 500) return fail("amount must be 1 to 500 test USDC");
    if (target.resolved || target.endTs <= Date.now() / 1000) return fail("This market has closed: the US market is open.");
    const bal = await connection.getTokenAccountBalance(getAssociatedTokenAddressSync(usdc, account)).then((b) => b.value.uiAmount ?? 0).catch(() => 0);
    if (bal < amount) return fail(`You have ${bal} test USDC on devnet. Tap "Get 1,000 test USDC" first.`);
    const fresh = await client.fetchMarket(market);
    if (!fresh) return fail("Market not found", 404);
    const dir: SwapDirection = side === "yes" ? "usdcToYes" : "usdcToNo";
    const raw = Math.round(amount * 1e6);
    const q = quoteSwap(fresh, dir, raw);
    ixs = [...atas, await client.ix.swap({ signer: account, market, direction: dir, amountIn: raw, minOutput: minOutput(q), creatorAuthority: fresh.authority })];
    message = `${(q.out / 1e6).toFixed(2)} ${side === "yes" ? "HIGHER" : "LOWER"} shares of ${ticker}. Each pays 1 test USDC if right; settles at the open.`;
  }

  try {
    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    const tx = new Transaction({ feePayer: account, recentBlockhash: blockhash }).add(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }), ...ixs);
    return json({ type: "transaction", transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"), message });
  } catch (e) {
    console.error("blink tx", e);
    return fail("Could not build the transaction, try again", 500);
  }
}
