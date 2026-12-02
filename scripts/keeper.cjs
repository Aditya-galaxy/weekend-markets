// Weekend Markets keeper. One idempotent pass; run it every 15 minutes (GitHub Actions cron) or by hand.
//
//   1. While Wall Street is shut for the weekend, make sure every stock on the plan has a market:
//      "TSLA opens above 424.46 on 2026-12-07", seeded at Monday Open's fair odds, closing at the 9:30 ET open.
//   2. After the open, resolve each expired market from the official open, and write the evidence
//      (close, open, final market odds, model odds, source) as a memo in the same transaction.
//
//   APP_URL=https://… node scripts/keeper.cjs            normal pass
//   APP_URL=http://localhost:3219 node scripts/keeper.cjs --test   also on weekday nights, names end in " · test"
//   --dry-run                                           print what it would do
const { PublicKey } = require("@solana/web3.js");
const { capitalPhi, i80f48ToNumber } = require("@pm-amm/sdk/math");
const { client, resolveWithEvidence } = require("./pm.cjs");

const APP_URL = process.env.APP_URL || "http://localhost:3219";
const LIQUIDITY = Number(process.env.WM_LIQUIDITY || 80); // mUSDC seeded per market at creation
const TARGET = Number(process.env.WM_TARGET_LIQUIDITY || 300); // mUSDC per market once the faucet allows
const FAUCET = "https://pm-amm-devnet.vercel.app/api/faucet";
const args = new Set(process.argv.slice(2));
const TEST = args.has("--test");
const DRY = args.has("--dry-run");

const marketName = (t, strike, session, test) => `${t} opens above ${strike.toFixed(2)} on ${session}${test ? " · test" : ""}`;
const parseName = (n) => {
  const m = n.match(/^([A-Z0-9-]{1,10}) opens above (\d+\.\d{2}) on (\d{4}-\d{2}-\d{2})( · test)?$/);
  return m ? { ticker: m[1], strike: Number(m[2]), session: m[3], test: !!m[4] } : null;
};
const bps = (p) => Math.round(Math.min(0.99, Math.max(0.01, p)) * 10000);
const log = (...a) => console.log(new Date().toISOString(), ...a);

/** YES price at expiry from stored reserves (liquidity decay scales both reserves, so the ratio is unchanged). */
function finalPrice(m) {
  const lLast = i80f48ToNumber(m.lZero) * Math.sqrt(Math.max(m.endTs.toNumber() - m.lastAccrualTs.toNumber(), 1));
  return capitalPhi((i80f48ToNumber(m.reserveNo) - i80f48ToNumber(m.reserveYes)) / lLast);
}

/** Official open for a New York session date, from Yahoo's daily chart (null until that session has opened). */
async function yahooOpen(ticker, session) {
  const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=1mo`, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!res.ok) return null;
  const r = (await res.json())?.chart?.result?.[0];
  if (!r) return null;
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
  const i = r.timestamp.findIndex((t) => fmt.format(new Date(t * 1000)) === session);
  const open = i >= 0 ? r.indicators.quote[0].open[i] : null;
  // Only trust it 15 minutes after 9:30 ET, once the opening auction prints are in.
  return open && Date.now() > r.timestamp[i] * 1000 + 15 * 60 * 1000 ? open : null;
}

async function usdcBalance(c) {
  const accts = await c.connection.getParsedTokenAccountsByOwner(c.kp.publicKey, { mint: c.pm.collateralMint });
  return accts.value.reduce((a, x) => a + Number(x.account.data.parsed.info.tokenAmount.uiAmount || 0), 0);
}

async function topUp(c, need) {
  let bal = await usdcBalance(c);
  if (bal >= need) return bal;
  const res = await fetch(FAUCET, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: c.kp.publicKey.toBase58() }) });
  log("faucet", res.status);
  if (res.ok) { await c.connection.confirmTransaction((await res.json()).signature, "confirmed"); bal = await usdcBalance(c); }
  return bal;
}

(async () => {
  const c = client();
  const plan = await (await fetch(`${APP_URL}/api/weekend`)).json();
  if (!plan.market) throw new Error(`bad plan from ${APP_URL}`);
  const now = Date.now();
  const all = await c.pm.program.account.market.all([{ memcmp: { offset: 8, bytes: c.kp.publicKey.toBase58() } }]);
  const mine = all.map((a) => ({ pda: a.publicKey, m: a.account, name: Buffer.from(a.account.name).toString("utf8").replace(/\0+$/, "") }))
    .map((x) => ({ ...x, p: parseName(x.name) })).filter((x) => x.p);
  const have = new Set(mine.map((x) => x.name));
  log(`market ${plan.market.open ? "open" : "shut"}, next ${plan.market.nextSession}, ${mine.length} markets on chain`);

  // 1. Create
  const closesIn = (plan.market.nextOpen - now) / 1000;
  const canCreate = !plan.market.open && (plan.weekend || TEST) && closesIn > 30 * 60;
  if (canCreate) {
    const todo = plan.stocks.filter((s) => s.close && s.fair !== null && !have.has(marketName(s.ticker, s.close, plan.market.nextSession, !plan.weekend)));
    if (todo.length && !DRY) await topUp(c, LIQUIDITY * todo.length);
    for (const s of todo) {
      const name = marketName(s.ticker, s.close, plan.market.nextSession, !plan.weekend);
      log("create", name, `start ${(s.fair * 100).toFixed(1)}%`);
      if (DRY) continue;
      if ((await usdcBalance(c)) < LIQUIDITY) { log("out of mUSDC, rest next pass"); break; }
      try {
        const r = await c.pm.send.createMarket({ name, durationSecs: Math.floor(closesIn - (Date.now() - now) / 1000), initialPriceBps: bps(s.fair), depositUsdc: LIQUIDITY });
        log("  ", r.marketPda, r.signature);
      } catch (e) { log("  failed", e.message); }
    }
  }

  // 2. Deepen: the faucet gives 1,000 mUSDC an hour, so markets start thin and get topped up over later passes,
  //    once each, up to TARGET deposited in total (the dynamic pm-AMM then releases it back as √(T−t) decays).
  if (!DRY) {
    const open = mine.filter((x) => !x.m.resolved && x.m.endTs.toNumber() * 1000 > Date.now() + 3600_000);
    let bal = open.length ? await topUp(c, 1) : 0;
    for (const x of open) {
      const lp = await c.pm.fetchLpPosition(x.pda, c.kp.publicKey).catch(() => null);
      const deposited = lp ? Number(lp.collateralDeposited.toString()) / 1e6 : 0;
      const add = Math.floor(Math.min(TARGET - deposited, bal - 5));
      if (add < 20) continue;
      try { log("deepen", x.name, `+${add}`, await c.pm.send.depositLiquidity(x.pda, add)); bal -= add; }
      catch (e) { log("  deepen failed", e.message); }
    }
  }

  // 3. Resolve
  for (const x of mine) {
    if (x.m.resolved || x.m.endTs.toNumber() * 1000 > now) continue;
    // Weekend sessions come graded by the app (with the model's call); otherwise read the official open directly.
    const g = plan.grades.find((g) => g.ticker === x.p.ticker && g.session === x.p.session)
      ?? await yahooOpen(x.p.ticker, x.p.session).then((open) => open && { open, model: null });
    if (!g) { log("waiting for the open:", x.name); continue; }
    const open = Math.round(g.open * 100) / 100;
    const outcome = open > x.p.strike ? "YES" : "NO";
    const memo = ["weekend-markets:v1:resolve", x.p.ticker, x.p.session, `close=${x.p.strike.toFixed(2)}`, `open=${open.toFixed(2)}`, outcome,
      `start=${(x.m.initialPriceBps / 10000).toFixed(3)}`, `mkt=${finalPrice(x.m).toFixed(3)}`, `model=${g.model === null ? "na" : g.model.toFixed(3)}`, `src=yahoo${x.p.test ? "-test" : ""}`].join(":");
    log("resolve", x.name, "->", outcome, memo);
    if (DRY) continue;
    try { log("  ", await resolveWithEvidence(c, x.pda, outcome === "YES" ? "yes" : "no", memo)); }
    catch (e) { log("  failed", e.message); }
  }
})().catch((e) => { console.error(e); process.exit(1); });
