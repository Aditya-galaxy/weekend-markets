import { callsOpen, getForecasts } from "@/lib/forecast";
import { buildCallTransaction, CHAIN_ID, memoFor, validAccount, type Direction } from "@/lib/solana";
import { nyClock, nyDay, pct, usd } from "@/lib/format";

// Solana Actions spec (what Blinks render): GET describes the buttons, POST returns a transaction to sign.
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids": CHAIN_ID,
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const fail = (message: string, status = 400) => json({ message }, status);

type Ctx = { params: Promise<{ ticker: string }> };

export const OPTIONS = () => new Response(null, { headers: HEADERS });

export async function GET(req: Request, { params }: Ctx) {
  const ticker = (await params).ticker.toUpperCase();
  const f = (await getForecasts()).get(ticker);
  if (!f) return fail(`No forecast for ${ticker}`, 404);
  const origin = new URL(req.url).origin;
  const open = callsOpen(f);
  const solanaSays = f.move === null ? "" : ` Solana says ${pct(f.move)} (${usd(f.impliedOpen)}), read from ${f.via}.`;

  return json({
    type: "action",
    icon: `${origin}/api/og/${ticker}`,
    title: `Where will ${ticker} open ${open ? nyDay(f.market.nextSession) : "next"}?`,
    description: open
      ? `${f.name} closed at ${usd(f.close)} on ${nyDay(f.market.lastSession)}.${solanaSays} Make your call before ${nyClock(f.market.nextOpen)}; it is written to Solana and graded at the open.`
      : "Calls open when the US market closes.",
    label: "Make your call",
    disabled: !open,
    ...(open ? {} : { error: { message: "The US market is open. Calls reopen at the close." } }),
    links: {
      actions: [
        { type: "transaction", label: "Opens higher ↑", href: `/api/actions/call/${ticker}?dir=up` },
        { type: "transaction", label: "Opens lower ↓", href: `/api/actions/call/${ticker}?dir=down` },
      ],
    },
  });
}

export async function POST(req: Request, { params }: Ctx) {
  const ticker = (await params).ticker.toUpperCase();
  const dir = new URL(req.url).searchParams.get("dir") as Direction | null;
  if (dir !== "up" && dir !== "down") return fail("dir must be up or down");
  const body = await req.json().catch(() => null);
  if (!validAccount(body?.account)) return fail("Missing or invalid account");

  const f = (await getForecasts()).get(ticker);
  if (!f) return fail(`No forecast for ${ticker}`, 404);
  if (!callsOpen(f)) return fail("The US market is open. Calls reopen at the close.");

  try {
    const transaction = await buildCallTransaction(body.account, memoFor(ticker, dir, f.market.nextSession));
    return json({
      type: "transaction",
      transaction,
      message: `${ticker} opens ${dir === "up" ? "higher" : "lower"} on ${nyDay(f.market.nextSession)}: your call is on Solana. Graded at ${nyClock(f.market.nextOpen)}.`,
    });
  } catch (e) {
    console.error("build call tx", e);
    return fail("Could not build the transaction, try again", 500);
  }
}
