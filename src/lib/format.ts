export const usd = (v: number | null) =>
  v === null
    ? "—"
    : v.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: v < 1 ? 4 : 2, maximumFractionDigits: v < 1 ? 4 : 2 });

export const pct = (v: number | null, digits = 2) =>
  v === null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(digits)}%`;

export const tone = (v: number | null) => (v === null || Math.abs(v) < 0.0005 ? "text-muted" : v > 0 ? "text-up" : "text-down");

export const compact = (v: number) => v.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });

export const nyDay = (date: string) =>
  new Date(date + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export const nyClock = (ms: number) =>
  new Date(ms).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " ET";

export const dexName = (id: string) =>
  ({ "raydium-clmm": "Raydium CLMM", raydium: "Raydium", orca: "Orca", meteora: "Meteora", "meteora-damm-v2": "Meteora DAMM", byreal: "Byreal", hadron: "Hadron" })[id] ?? id;

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const jupiterUrl = (mint: string) => `https://jup.ag/swap/${USDC}-${mint}`;
