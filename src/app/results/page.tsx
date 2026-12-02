import { connection } from "next/server";
import { Suspense } from "react";
import { getResolutions, type Resolution } from "@/lib/weekend";
import { brier } from "@/lib/odds";
import { explorerTx } from "@/lib/pm/config";
import { nyDay, usd } from "@/lib/format";

export const metadata = { title: "Results · Weekend Markets" };

export default function Results() {
  return (
    <>
      <section className="mb-8 max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Who called the open better?</h1>
        <p className="mt-3 text-muted">
          Every settled market, read from Solana. Each one was resolved in a transaction that also carries the evidence:
          Friday&apos;s close, Monday&apos;s official open, the odds the market started at, where traders left it, and what
          Monday Open&apos;s model said. The Brier score grades each set of odds (0 is perfect, 0.25 is a coin flip).
        </p>
      </section>
      <Suspense fallback={<p className="text-muted">Reading settlements from Solana…</p>}>
        <Table />
      </Suspense>
    </>
  );
}

async function Table() {
  await connection(); // live chain data: render per request
  const all = await getResolutions().catch(() => [] as Resolution[]);
  const showTest = all.every((r) => r.src.endsWith("-test"));
  const rows = all.filter((r) => showTest || !r.src.endsWith("-test"));
  if (!rows.length) return <p className="rounded-lg border border-line bg-panel p-4 text-sm text-muted">Nothing settled yet. The first weekend settles at Monday&apos;s open, 9:30am ET.</p>;
  const sessions = [...new Set(rows.map((r) => r.session))].sort().reverse();
  const score = (rs: Resolution[], k: "start" | "market" | "model") =>
    brier(rs.filter((r) => r[k] !== null).map((r) => ({ p: r[k] as number, yes: r.outcome === "YES" })));
  const fmt = (v: number | null) => (v === null ? "—" : v.toFixed(3));

  return (
    <>
      {showTest && <p className="mb-4 text-xs text-muted">Showing weekday test markets until the first weekend settles.</p>}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        {(["start", "market", "model"] as const).map((k) => (
          <div key={k} className="rounded-lg border border-line bg-panel p-4">
            <div className="text-xs text-muted">{{ start: "Starting odds (model at Friday's close)", market: "Final market odds (traders)", model: "Model at Sunday 8pm ET" }[k]}</div>
            <div className="num mt-1 text-2xl">{fmt(score(rows, k))}</div>
            <div className="mt-1 text-xs text-muted">Brier score over {rows.filter((r) => r[k] !== null).length} markets</div>
          </div>
        ))}
      </div>
      {sessions.map((s) => {
        const rs = rows.filter((r) => r.session === s);
        return (
          <section key={s} className="mb-8">
            <h2 className="mb-2 text-lg font-semibold tracking-tight">Open of {nyDay(s)}</h2>
            <div className="overflow-x-auto rounded-lg border border-line bg-panel">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr className="border-b border-line">
                    <th className="px-4 py-2 font-normal">Stock</th>
                    <th className="px-4 py-2 text-right font-normal">Close → open</th>
                    <th className="px-4 py-2 font-normal">Outcome</th>
                    <th className="px-4 py-2 text-right font-normal">Started</th>
                    <th className="px-4 py-2 text-right font-normal">Market ended</th>
                    <th className="px-4 py-2 text-right font-normal">Model</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {rs.map((r) => (
                    <tr key={r.sig} className="border-b border-line last:border-0">
                      <td className="px-4 py-2 font-medium">{r.ticker}</td>
                      <td className="num px-4 py-2 text-right">{usd(r.close)} → {usd(r.open)}</td>
                      <td className={`px-4 py-2 ${r.outcome === "YES" ? "text-up" : "text-down"}`}>{r.outcome === "YES" ? "Higher" : "Lower"}</td>
                      <td className="num px-4 py-2 text-right">{Math.round(r.start * 100)}%</td>
                      <td className="num px-4 py-2 text-right">{Math.round(r.market * 100)}%</td>
                      <td className="num px-4 py-2 text-right">{r.model === null ? "—" : `${Math.round(r.model * 100)}%`}</td>
                      <td className="px-4 py-2 text-right text-xs"><a href={explorerTx(r.sig)} target="_blank" rel="noreferrer" className="text-accent hover:underline">evidence ↗</a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </>
  );
}
