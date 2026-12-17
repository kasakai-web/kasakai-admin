/* Display helpers for the market viewer. Everything is shown in IST, the calendar
   the games are played on. Pure. */

const IST = "Asia/Kolkata";

/** Each scraped site's display name, by its source key in the scraper. A site the
    scraper adds later shows its key until it is named here; nothing else is needed. */
const SOURCE_NAMES: Readonly<Record<string, string>> = {
  sportssocial: "Sports Social",
  hof: "Humans of Football",
};

export function sourceName(source: string): string {
  return SOURCE_NAMES[source] ?? source;
}

const dateTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false,
});
const dayOnly = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST, weekday: "short", day: "2-digit", month: "short",
});

export function istDateTime(value?: Date | string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : dateTime.format(d);
}

export function istDay(value?: Date | string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : dayOnly.format(d);
}

export function rupees(paise?: number | null): string {
  if (typeof paise !== "number") return "—";
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

export function pct(ratio?: number | null, digits = 0): string {
  if (typeof ratio !== "number" || !Number.isFinite(ratio)) return "—";
  return `${(ratio * 100).toFixed(digits)}%`;
}

export function count(n?: number | null): string {
  return typeof n === "number" ? n.toLocaleString("en-IN") : "—";
}

export function ago(value?: Date | string | null, now: Date = new Date()): string {
  if (!value) return "never";
  const mins = Math.round((now.getTime() - new Date(value).getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours} h ${mins % 60} min ago`;
  return `${Math.floor(hours / 24)} days ago`;
}

export function minutes(seconds?: number | null): string {
  return typeof seconds === "number" ? `${(seconds / 60).toFixed(1)} min` : "—";
}

/** Rupees for CSV: a number, not "₹1,390", so spreadsheets can sum it. */
export function inr(paise?: number | null): number | null {
  return typeof paise === "number" ? paise / 100 : null;
}

/** IST date (YYYY-MM-DD) for filenames and CSV. */
export function istIsoDay(value: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(value);
}

export function istIsoTime(value?: Date | null): string | null {
  if (!value) return null;
  return new Intl.DateTimeFormat("en-GB", { timeZone: IST, hour: "2-digit", minute: "2-digit", hour12: false }).format(value);
}
