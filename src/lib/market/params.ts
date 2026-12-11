/* The market viewer's query string → a typed query → a MongoDB filter. Pure: no
   driver, no Next, so it is unit-tested directly (params.test.ts).

   Every value is read as a plain string, checked against a whitelist or a pattern,
   and only then placed in a filter — as a VALUE, never as a key. Nothing from the
   URL can become an operator, so `?city[$ne]=x` and friends are simply ignored.

   Filters that depend on the scraper's document layout (v1 or v2) come from shape.ts. */

import { labelFilter, parseVenueKey, venueFilter, whenFilter } from "./shape.ts";

export type SearchParams = Record<string, string | string[] | undefined>;

export const PAGE_SIZE = 50;

/** The site's own urgency label, as the scraper keys it (`sourceData.urgency`; v1
    `status`). Every site's parser maps its wording onto these keys: Humans of Football
    uses open / filling_fast / full, Sports Social all but open. */
export const STATUSES = ["open", "filling_fast", "few_left", "full", "cancelled", "unknown"] as const;
/** "When": the lifecycle, plus `removed` (a state in v2). */
export const LIFECYCLES = ["upcoming", "started", "ended", "removed"] as const;

/** Sort keys offered in the URL → the field sorted on. `fill` is computed per row. */
export const GAME_SORTS = {
  kickoff: "startsAt",
  price: "price.currentPaise",
  fill: "fill",
  left: "capacity.left",
  booked: "capacity.booked",
  city: "city",
  venue: "venue.name",
  firstSeen: "firstSeenAt",
  checked: "pageReadAt", // computed per row: when the game page was last read
} as const;

export const VENUE_SORTS = {
  games: "games",
  upcoming: "upcoming",
  fill: "avgFill",
  price: "medianPrice",
  soldOut: "soldOut",
  cancelled: "cancelled",
  name: "name",
  city: "city",
  lastSeen: "lastSeen",
} as const;

export const CITY_SORTS = {
  games: "games",
  upcoming: "upcoming",
  venues: "venues",
  fill: "avgFill",
  price: "medianPrice",
  soldOut: "soldOut",
  cancelled: "cancelled",
  city: "_id",
} as const;

export type Dir = 1 | -1;

export interface GameQuery {
  site?: string; // the scraper's source key: one site, or every site when absent
  city?: string;
  from?: string; // YYYY-MM-DD, IST calendar day, inclusive
  to?: string;
  status?: (typeof STATUSES)[number];
  lifecycle?: (typeof LIFECYCLES)[number];
  venue?: string; // "<source>:<id>"
  format?: string;
  minPrice?: number; // rupees
  maxPrice?: number;
  read?: boolean; // only games whose seat count has been read
  q?: string;
  sort: keyof typeof GAME_SORTS;
  dir: Dir;
  page: number;
}

export interface GroupQuery<S extends string> {
  site?: string;
  city?: string;
  q?: string;
  sort: S;
  dir: Dir;
}

export interface RunQuery {
  site?: string;
  page: number;
}

/** The first value of a parameter, trimmed and length-capped; "" reads as absent. */
export function one(sp: SearchParams, key: string, max = 80): string | undefined {
  const raw = sp[key];
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim();
  return value ? value.slice(0, max) : undefined;
}

/* A site is the scraper's source key ("sportssocial", "hof"): the same shape as a venue
   key's prefix. Any well-formed key is accepted rather than a fixed list, so a site the
   scraper adds later can be picked before it has a display name. */
const SITE = /^[a-z][a-z0-9_]{0,31}$/;

export function parseSite(raw: string | undefined): string | undefined {
  return raw && SITE.test(raw) ? raw : undefined;
}

/** The site the URL asks for; undefined means every site. Read longer than a key can
    be, so cutting the value to length can never make a bad one valid. */
export function siteOf(sp: SearchParams): string | undefined {
  return parseSite(one(sp, "site", 40));
}

function pick<T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined {
  return allowed.find((a) => a === value);
}

function int(value: string | undefined, min: number, max: number): number | undefined {
  if (!value || !/^\d{1,9}$/.test(value)) return undefined;
  const n = Number(value);
  return n >= min && n <= max ? n : undefined;
}

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function dir(sp: SearchParams, fallback: Dir): Dir {
  const d = one(sp, "dir");
  return d === "asc" ? 1 : d === "desc" ? -1 : fallback;
}

export function parseGameQuery(sp: SearchParams): GameQuery {
  const sortKey = one(sp, "sort");
  // Own keys only: `"__proto__" in GAME_SORTS` is true, `Object.hasOwn` is not.
  const sort = sortKey && Object.hasOwn(GAME_SORTS, sortKey) ? (sortKey as keyof typeof GAME_SORTS) : "kickoff";
  const from = one(sp, "from");
  const to = one(sp, "to");
  return {
    site: siteOf(sp),
    city: one(sp, "city"),
    from: from && DAY.test(from) ? from : undefined,
    to: to && DAY.test(to) ? to : undefined,
    status: pick(one(sp, "status"), STATUSES),
    lifecycle: pick(one(sp, "lifecycle"), LIFECYCLES),
    venue: parseVenueKey(one(sp, "venue", 100)),
    format: one(sp, "format")?.match(/^\d{1,2}v\d{1,2}$/)?.[0],
    minPrice: int(one(sp, "min"), 0, 100_000),
    maxPrice: int(one(sp, "max"), 0, 100_000),
    read: one(sp, "read") === "1" ? true : undefined,
    q: one(sp, "q"),
    sort,
    // Kickoff reads soonest-first; every other column reads biggest-first.
    dir: dir(sp, sort === "kickoff" || sort === "city" || sort === "venue" ? 1 : -1),
    page: int(one(sp, "page"), 1, 100_000) ?? 1,
  };
}

export function parseGroupQuery<S extends string>(
  sp: SearchParams,
  sorts: Record<S, string>,
  fallback: S,
): GroupQuery<S> {
  const sortKey = one(sp, "sort");
  const sort = sortKey && Object.hasOwn(sorts, sortKey) ? (sortKey as S) : fallback;
  return { site: siteOf(sp), city: one(sp, "city"), q: one(sp, "q"), sort, dir: dir(sp, -1) };
}

export function parseRunQuery(sp: SearchParams): RunQuery {
  return { site: siteOf(sp), page: int(one(sp, "page"), 1, 100_000) ?? 1 };
}

export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The games collection filter for a query. Shared by the table and the CSV export,
    so the file always holds exactly the rows the screen describes. */
export function gameFilter(q: Omit<GameQuery, "sort" | "dir" | "page">): Record<string, unknown> {
  const and: Record<string, unknown>[] = [];
  if (q.site) and.push({ source: q.site });
  if (q.city) and.push({ city: q.city });
  if (q.from || q.to) {
    // localDate is the IST calendar day as YYYY-MM-DD, so string order is date order.
    and.push({ localDate: { ...(q.from && { $gte: q.from }), ...(q.to && { $lte: q.to }) } });
  }
  if (q.status) and.push(labelFilter(q.status));
  if (q.lifecycle) and.push(whenFilter(q.lifecycle));
  if (q.venue) and.push(venueFilter(q.venue));
  if (q.format) and.push({ format: q.format });
  if (q.minPrice !== undefined || q.maxPrice !== undefined) {
    and.push({
      "price.currentPaise": {
        ...(q.minPrice !== undefined && { $gte: q.minPrice * 100 }),
        ...(q.maxPrice !== undefined && { $lte: q.maxPrice * 100 }),
      },
    });
  }
  if (q.read) and.push({ "capacity.total": { $gt: 0 } });
  if (q.q) {
    const rx = { $regex: escapeRegex(q.q), $options: "i" };
    and.push({ $or: [{ title: rx }, { "venue.name": rx }, { externalId: rx }] });
  }
  return and.length ? { $and: and } : {};
}

/** Filter for the venue and city roll-ups: they aggregate over games. */
export function groupFilter(q: { site?: string; city?: string; q?: string }): Record<string, unknown> {
  const and: Record<string, unknown>[] = [];
  if (q.site) and.push({ source: q.site });
  if (q.city) and.push({ city: q.city });
  if (q.q) and.push({ "venue.name": { $regex: escapeRegex(q.q), $options: "i" } });
  return and.length ? { $and: and } : {};
}

/** The scrape_runs filter: one site's runs, or every site's. */
export function runFilter(q: { site?: string }): Record<string, unknown> {
  return q.site ? { source: q.site } : {};
}

/** A query string for links: the current values with some replaced or removed.
    Empty values are dropped so URLs stay short. */
export function withParams(sp: SearchParams, changes: Record<string, string | number | undefined>): string {
  const out = new URLSearchParams();
  for (const [key, raw] of Object.entries(sp)) {
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (value && !(key in changes)) out.set(key, value);
  }
  for (const [key, value] of Object.entries(changes)) {
    if (value !== undefined && value !== "") out.set(key, String(value));
  }
  const s = out.toString();
  return s ? `?${s}` : "";
}
