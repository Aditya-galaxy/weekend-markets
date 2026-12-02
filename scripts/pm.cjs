// Shared keeper plumbing: devnet pm-AMM client signing with the builder keypair.
const fs = require("fs");
const path = require("path");
const { Connection, Keypair, PublicKey, Transaction, ComputeBudgetProgram, TransactionInstruction } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { PmAmmClient } = require("@pm-amm/sdk");

const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"); // devnet mock USDC
const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const RPC = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
if (!RPC.includes("devnet")) throw new Error("Weekend Markets runs on devnet only");

function loadKeypair() {
  // CI passes the secret as a JSON array in an env var; locally it is a gitignored file.
  const raw = process.env.BUILDER_KEYPAIR || fs.readFileSync(path.join(__dirname, "..", ".keys", "builder-devnet.json"), "utf8");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
}

function client() {
  const connection = new Connection(RPC, "confirmed");
  const kp = loadKeypair();
  const provider = new AnchorProvider(connection, new Wallet(kp), { commitment: "confirmed" });
  return { connection, kp, provider, pm: PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT) };
}

const memoIx = (text, signer) => new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: signer, isSigner: true, isWritable: false }], data: Buffer.from(text, "utf8") });

/** Resolve a market and write the evidence (close, open, source) as a memo in the same transaction. */
async function resolveWithEvidence({ pm, provider, kp }, market, side, evidence) {
  const ix = await pm.ix.resolveMarket({ signer: kp.publicKey, market, side });
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ix, memoIx(evidence, kp.publicKey));
  return provider.sendAndConfirm(tx, []);
}

module.exports = { PROGRAM_ID, USDC_MINT, RPC, client, memoIx, resolveWithEvidence };
