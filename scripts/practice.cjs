// Practice run on devnet: create a 5-minute market seeded at 62%, buy both sides, resolve with evidence, claim.
const { client, resolveWithEvidence } = require("./pm.cjs");
const { PublicKey } = require("@solana/web3.js");
(async () => {
  const c = client();
  const { marketId, marketPda, signature } = await c.pm.send.createMarket({
    name: "PRACTICE opens above 100.00 on 2026-12-03", durationSecs: 420, initialPriceBps: 6200, depositUsdc: 50,
  });
  console.log("created", marketId, marketPda, signature);
  const market = new PublicKey(marketPda);
  const m0 = await c.pm.fetchMarket(market);
  console.log("start price bps", m0.initialPriceBps);
  console.log("buy yes", await c.pm.send.swap(market, "usdcToYes", 5_000_000, 0));
  console.log("buy no", await c.pm.send.swap(market, "usdcToNo", 2_000_000, 0));
  const end = m0.endTs.toNumber() * 1000;
  console.log("waiting for expiry", new Date(end).toISOString());
  while (Date.now() < end + 5000) await new Promise((r) => setTimeout(r, 10000));
  console.log("resolve", await resolveWithEvidence(c, market, "yes", "weekend-markets:v1:resolve:PRACTICE:2026-12-03:close=100.00:open=101.20:YES:src=practice"));
  console.log("claim", await c.pm.send.claimWinnings(market));
  const m1 = await c.pm.fetchMarket(market);
  console.log("resolved", m1.resolved, "winningSide", m1.winningSide);
})().catch((e) => { console.error(e); process.exit(1); });
