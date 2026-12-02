// US stock market calendar in New York time. No dependencies: offsets come from Intl.

const HOLIDAYS = new Set([
  // NYSE full-day closures
  "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19",
  "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
  "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18",
  "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
]);
const EARLY_CLOSE = new Set(["2026-11-27", "2026-12-24", "2027-11-26"]); // 13:00 ET

/** Offset of New York from UTC, in minutes, at a given instant (e.g. -300 in winter). */
function nyOffset(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(at);
  const p = (t: string) => Number(parts.find((x) => x.type === t)!.value);
  const asUtc = Date.UTC(p("year"), p("month") - 1, p("day"), p("hour"), p("minute"));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** UTC instant for a New York wall-clock time. */
export function nyTime(date: string, hh: number, mm = 0): Date {
  const [y, m, d] = date.split("-").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  return new Date(guess.getTime() - nyOffset(guess) * 60000);
}

export const nyDate = (at: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(at);

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function isTradingDay(date: string): boolean {
  const dow = new Date(date + "T12:00:00Z").getUTCDay();
  return dow !== 0 && dow !== 6 && !HOLIDAYS.has(date);
}

export const openOf = (date: string) => nyTime(date, 9, 30);
export const closeOf = (date: string) => nyTime(date, EARLY_CLOSE.has(date) ? 13 : 16);

export function nextTradingDay(date: string): string {
  let d = addDays(date, 1);
  while (!isTradingDay(d)) d = addDays(d, 1);
  return d;
}

export function prevTradingDay(date: string): string {
  let d = addDays(date, -1);
  while (!isTradingDay(d)) d = addDays(d, -1);
  return d;
}

export type MarketState =
  | { open: true; session: string; closesAt: Date }
  | { open: false; lastSession: string; lastClose: Date; nextSession: string; nextOpen: Date; daysShut: number };

export function marketState(now: Date): MarketState {
  const today = nyDate(now);
  if (isTradingDay(today) && now >= openOf(today) && now < closeOf(today)) {
    return { open: true, session: today, closesAt: closeOf(today) };
  }
  const lastSession = isTradingDay(today) && now >= closeOf(today) ? today : prevTradingDay(today);
  const nextSession = nextTradingDay(lastSession);
  const daysShut = Math.round((Date.parse(nextSession) - Date.parse(lastSession)) / 86400000);
  return { open: false, lastSession, lastClose: closeOf(lastSession), nextSession, nextOpen: openOf(nextSession), daysShut };
}

/**
 * When other venues start trading US stocks again (24/5 overnight brokers open Sunday 20:00 ET).
 * Token moves before this are information nobody else has; the scorecard only counts those.
 */
export function overnightVenuesOpen(nextSession: string): Date {
  return nyTime(addDays(nextSession, -1), 20);
}
