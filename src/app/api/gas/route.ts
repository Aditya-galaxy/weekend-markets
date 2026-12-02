import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { DEVNET_RPC } from "@/lib/pm/config";

// Gas drip: test wallets get 0.01 devnet SOL for fees, so a visitor never has to find a devnet faucet.
// Paid by a devnet-only sponsor key (not the market authority). Devnet SOL has no value; limits stop draining.
const DRIP = 0.01 * LAMPORTS_PER_SOL;
const LOW = 0.004 * LAMPORTS_PER_SOL;
const seen = new Map<string, number>(); // wallet -> last drip (ms)
let hourStart = 0, hourCount = 0;

export async function POST(req: Request) {
  const raw = process.env.SPONSOR_KEYPAIR;
  if (!raw) return Response.json({ error: "gas drip not configured" }, { status: 503 });
  const body = await req.json().catch(() => null);
  let wallet: PublicKey;
  try {
    wallet = new PublicKey(body?.wallet);
  } catch {
    return Response.json({ error: "bad wallet" }, { status: 400 });
  }
  const now = Date.now();
  if (now - (seen.get(wallet.toBase58()) ?? 0) < 3_600_000) return Response.json({ error: "one drip per hour" }, { status: 429 });
  if (now - hourStart > 3_600_000) {
    hourStart = now;
    hourCount = 0;
  }
  if (hourCount >= 200) return Response.json({ error: "drip busy, try later" }, { status: 429 });

  const connection = new Connection(DEVNET_RPC, "confirmed");
  if ((await connection.getBalance(wallet)) >= LOW) return Response.json({ ok: true, sol: 0 });
  const sponsor = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
  seen.set(wallet.toBase58(), now);
  hourCount++;
  try {
    const sig = await sendAndConfirmTransaction(
      connection,
      new Transaction().add(SystemProgram.transfer({ fromPubkey: sponsor.publicKey, toPubkey: wallet, lamports: DRIP })),
      [sponsor],
      { commitment: "confirmed" },
    );
    return Response.json({ ok: true, sol: DRIP / LAMPORTS_PER_SOL, signature: sig });
  } catch (e) {
    seen.delete(wallet.toBase58());
    console.error("gas drip", e);
    return Response.json({ error: "drip failed" }, { status: 502 });
  }
}
