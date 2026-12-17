/* The scraper's two document layouts, read as one. Pure: no driver, no Next, so it is
   unit-tested directly (shape.test.ts).

   kasakai-scraper v1 stored one Sports Social-shaped document per game; v2 stores the
   same fields for every site it scrapes (kasakai-scraper/README.md, "Data"). A database
   holds one layout or the other: `scraper migrate-v2` converts all of it at once. A
   converted game keeps its v1 fields until `migrate-v2 --drop-v1`, but nothing updates
   them any more, so every read prefers v2, and switches on the document's own
   `schemaVersion` wherever both could be present.

   This file is the ONE place that knows both layouts. The views (TypeScript: what a
   page or a CSV shows) and the expressions and filters (MongoDB: what a query counts,
   sorts and selects) state the same rules side by side, so a badge and the count
   beside it cannot disagree. */

import type { ObjectId } from "mongodb";
import { istDateTime, rupees } from "./format.ts";

export const SCHEMA_V2 = 2;

export const STATES = ["scheduled", "cancelled", "postponed", "removed"] as const;
export const BOOKINGS = ["open", "full", "closed"] as const;
export const MILESTONES = [
  "listed", "full", "reopened", "confirmed", "cancelled", "uncancelled", "postponed", "removed", "started",
] as const;

export type State = (typeof STATES)[number];
export type Booking = (typeof BOOKINGS)[number];
export type MilestoneName = (typeof MILESTONES)[number];

// -- documents --------------------------------------------------------------------------

export interface VenueRef {
  key?: string; // v2: "<source>:<externalId>"
  externalId?: string | number; // v2 a string, v1 a number
  name?: string;
  slug?: string;
  url?: string;
  mapsUrl?: string;
  address?: string;
  geo?: { coordinates?: [number, number] };
}

export interface GameDoc {
  _id: ObjectId;
  schemaVersion?: number;
  source: string;
  externalId: string;
  url: string;
  sport?: string;
  title: string;
  format?: string;
  teamSize?: number;
  city: string;
  citySlug?: string;
  metro?: string;
  localDate: string;
  localStart: string;
  weekday: string;
  startsAt: Date;
  endsAt?: Date;
  durationMins?: number;
  endsAtAssumed?: boolean;
  venue: VenueRef;
  price?: { listPaise?: number | null; currentPaise?: number | null; fromPaise?: number | null };
  capacity?: { total?: number; left?: number; booked?: number };
  lifecycle: string;
  firstSeenAt: Date;
  quality?: { listingFlags?: string[]; detailFlags?: string[] };
  parserVersion?: string;
  // v2
  state?: string;
  booking?: string;
  confirmed?: boolean;
  labels?: string[];
  tracked?: { booking?: string };
  /** What only one site has. The keys named here have columns of their own; any other
      key is shown as it is (`siteFields`), so a new site needs no change here. */
  sourceData?: {
    urgency?: string;
    confirmText?: string | null;
    gameOnBadge?: boolean;
    participants?: number | null;
    parties?: number | null;
    validFrom?: Date;
    [key: string]: unknown;
  };
  milestones?: Partial<Record<MilestoneName, { at: Date; after?: Date | null }>>;
  outcome?: {
    finalState?: string;
    finalBooked?: number | null;
    finalCapacity?: number | null;
    finalLeft?: number | null;
    via?: string;
    capturedAt?: Date;
    minutesFromStart?: number;
    finalStatus?: string; // v1
    finalTotal?: number | null; // v1
  };
  presence?: { lastListedAt?: Date; missingSince?: Date };
  detail?: { lastAt?: Date };
  // v1 (on converted games until --drop-v1; stale there, so read only as a fallback)
  status?: string;
  statusLabel?: string | null;
  participants?: { count?: number | null; parties?: number | null };
  schemaOrg?: { eventStatus?: string; availability?: string; validFrom?: Date };
  hints?: { confirmText?: string | null };
  lastSeenAt?: Date;
  lastDetailAt?: Date;
  cancelledObservedAt?: Date;
  /** Computed per row by the queries: booked ÷ total; null until a seat count is read. */
  fill?: number | null;
}

/** v2: every tracked field after the change, nested as on the game. */
export interface SnapshotStateV2 {
  title?: string;
  format?: string;
  teamSize?: number;
  startsAt?: Date;
  endsAt?: Date;
  venue?: { key?: string };
  price?: { currentPaise?: number | null; listPaise?: number | null; fromPaise?: number | null };
  capacity?: { total?: number | null; left?: number | null; booked?: number | null };
  state?: string;
  booking?: string;
  confirmed?: boolean;
  labels?: string[];
  sourceData?: Record<string, unknown>;
}

/** v1: a flat record. */
export interface SnapshotStateV1 {
  status?: string;
  statusLabel?: string | null;
  priceListPaise?: number | null;
  priceCurrentPaise?: number | null;
  capacityTotal?: number | null;
  capacityLeft?: number | null;
  booked?: number | null;
  participants?: number | null;
  eventStatus?: string | null;
  availability?: string | null;
  confirmText?: string | null;
}

export interface Change {
  path: string;
  from?: unknown;
  to?: unknown;
}

export interface SnapshotDoc {
  _id: ObjectId;
  gameId: ObjectId;
  source?: string;
  externalId: string;
  schemaVersion?: number;
  observedAt: Date;
  prevObservedAt?: Date | null;
  via: "listing" | "detail" | string;
  reason?: string | null;
  runId?: ObjectId;
  changed?: string[];
  diff?: Change[]; // v2
  // Which layout is told by `schemaVersion`; both are all-optional, so one type reads either.
  state: SnapshotStateV2 & SnapshotStateV1;
}

// -- games: the view a page or a CSV shows -------------------------------------------

export interface GameView {
  v2: boolean;
  /** Is the game on? */
  state: State;
  /** Can a seat be booked now? Undefined: nothing seen says. */
  booking?: Booking;
  /** Cancelled, or removed after being seen cancelled (it was called off, then deleted). */
  cancelled: boolean;
  cancelledAt?: Date;
  /** Upcoming and still listed: what every "upcoming" count counts. */
  upcoming: boolean;
  /** Booking was full when the game was last seen (kickoff does not count as full). */
  fullWhenLastSeen: boolean;
  /** One word for a table: cancelled / removed / postponed, else the lifecycle. */
  when: string;
  /** The site's own label: `labelKind` is its urgency key (params.ts STATUSES), `label`
      the site's own words. */
  labelKind?: string;
  label?: string;
  confirmed?: boolean;
  venueKey?: string;
  pageReadAt?: Date;
  lastSeenAt?: Date;
  listedFrom?: Date;
  parties?: number | null;
  confirmText?: string | null;
  outcome?: { state: string; booked?: number | null; capacity?: number | null; left?: number | null; via?: string };
  milestones: { name: MilestoneName; at: Date; after?: Date | null }[];
}

const CLOSED_AFTER: ReadonlySet<string> = new Set(["started", "ended"]);
// What a Sports Social label or a schema.org availability says about booking: the same
// maps the scraper's v2 parser applies (sportssocial/constants.py, core/jsonld.py).
const LABEL_BOOKING: Readonly<Record<string, Booking>> = {
  open: "open", filling_fast: "open", few_left: "open", full: "full",
};
const AVAILABILITY_BOOKING: Readonly<Record<string, Booking>> = {
  InStock: "open", LimitedAvailability: "open", SoldOut: "full",
};

function isState(value: unknown): value is State {
  return typeof value === "string" && (STATES as readonly string[]).includes(value);
}

function isBooking(value: unknown): value is Booking {
  return typeof value === "string" && (BOOKINGS as readonly string[]).includes(value);
}

/** v1 never stored booking: derived the way v2 does, seats first, then the page's
    availability, then the badge. */
function v1Booking(g: GameDoc): Booking | undefined {
  if (CLOSED_AFTER.has(g.lifecycle)) return "closed";
  const left = g.capacity?.left;
  if (typeof left === "number") return left === 0 ? "full" : "open";
  const availability = g.schemaOrg?.availability;
  if (availability && AVAILABILITY_BOOKING[availability]) return AVAILABILITY_BOOKING[availability];
  return g.status ? LABEL_BOOKING[g.status] : undefined;
}

function v1Cancelled(g: Pick<GameDoc, "status" | "outcome">): boolean {
  return g.status === "cancelled" || g.outcome?.finalStatus === "cancelled";
}

function v2Cancelled(g: Pick<GameDoc, "state" | "milestones">): boolean {
  return (
    g.state === "cancelled" ||
    (g.state === "removed" && Boolean(g.milestones?.cancelled) && !g.milestones?.uncancelled)
  );
}

export function venueKeyOf(g: Pick<GameDoc, "source" | "venue">): string | undefined {
  if (g.venue?.key) return g.venue.key;
  const id = g.venue?.externalId;
  return id === undefined || id === null || id === "" ? undefined : `${g.source}:${id}`;
}

function buildView(g: GameDoc): GameView {
  const v2 = g.schemaVersion === SCHEMA_V2;
  const cancelled = v2 ? v2Cancelled(g) : v1Cancelled(g);
  const state: State = v2
    ? isState(g.state) ? g.state : "scheduled"
    : cancelled ? "cancelled" : g.lifecycle === "removed" ? "removed" : "scheduled";
  const booking = v2
    ? isBooking(g.booking) ? g.booking : CLOSED_AFTER.has(g.lifecycle) ? "closed" : undefined
    : v1Booking(g);
  const lastSeenAt = g.presence?.lastListedAt ?? g.lastSeenAt;
  const outcome = g.outcome;
  const finalState = outcome?.finalState ?? outcome?.finalStatus;
  return {
    v2,
    state,
    booking,
    cancelled,
    cancelledAt: cancelled ? g.milestones?.cancelled?.at ?? g.cancelledObservedAt ?? lastSeenAt : undefined,
    upcoming: g.lifecycle === "upcoming" && g.state !== "removed",
    fullWhenLastSeen: v2 ? g.tracked?.booking === "full" : g.status === "full",
    when: cancelled ? "cancelled" : state === "removed" || state === "postponed" ? state : g.lifecycle,
    labelKind: v2 ? g.sourceData?.urgency : g.status,
    label: (v2 ? g.labels?.[0] : g.statusLabel) ?? undefined,
    confirmed: v2 ? g.confirmed : undefined,
    venueKey: venueKeyOf(g),
    pageReadAt: g.detail?.lastAt ?? g.lastDetailAt,
    lastSeenAt,
    listedFrom: g.sourceData?.validFrom ?? g.schemaOrg?.validFrom,
    parties: g.sourceData?.parties ?? g.participants?.parties,
    confirmText: g.sourceData?.confirmText ?? g.hints?.confirmText,
    outcome:
      outcome && finalState
        ? {
            state: finalState,
            booked: outcome.finalBooked,
            capacity: outcome.finalCapacity ?? outcome.finalTotal,
            left: outcome.finalLeft,
            via: outcome.via,
          }
        : undefined,
    milestones: MILESTONES.flatMap((name) => {
      const m = g.milestones?.[name];
      return m?.at ? [{ name, at: m.at, after: m.after }] : [];
    }).sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()),
  };
}

const views = new WeakMap<GameDoc, GameView>();

/** The view of a game document, computed once per document. */
export function gameView(g: GameDoc): GameView {
  let view = views.get(g);
  if (!view) {
    view = buildView(g);
    views.set(g, view);
  }
  return view;
}

// The `sourceData` keys a game page already shows in a cell of their own.
const SHOWN_ELSEWHERE: ReadonlySet<string> = new Set([
  "urgency", "confirmText", "confirmA", "confirmB", "gameOnBadge", "participants", "parties", "validFrom",
]);

function siteValue(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (value instanceof Date) return istDateTime(value);
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (Array.isArray(value)) return value.length ? value.map(String).join(", ") : undefined;
  if (typeof value === "object") return JSON.stringify(value);
  const text = String(value).trim();
  return text || undefined;
}

/** What only this game's site records, beyond the columns every site shares: e.g.
    Humans of Football's "game type". Empty values are left out; "gameType" reads as
    "game type". */
export function siteFields(g: Pick<GameDoc, "sourceData">): { name: string; value: string }[] {
  return Object.entries(g.sourceData ?? {}).flatMap(([key, raw]) => {
    const value = SHOWN_ELSEWHERE.has(key) ? undefined : siteValue(raw);
    return value === undefined ? [] : [{ name: key.replace(/([a-z\d])([A-Z])/g, "$1 $2").toLowerCase(), value }];
  });
}

// -- games: the same rules as MongoDB expressions ($addFields, $group) ---------------

const IS_V2 = { $eq: ["$schemaVersion", SCHEMA_V2] };
const has = (path: string) => ({ $ne: [{ $type: path }, "missing"] });
const LAST_SEEN = { $ifNull: ["$presence.lastListedAt", "$lastSeenAt"] };

export const EXPR = {
  /** `venueKeyOf`: "<source>:<id>" (v1 stored the id alone, as a number). */
  venueKey: { $ifNull: ["$venue.key", { $concat: ["$source", ":", { $toString: "$venue.externalId" }] }] },
  lastSeen: LAST_SEEN,
  pageReadAt: { $ifNull: ["$detail.lastAt", "$lastDetailAt"] },
  /** GameView.upcoming. v1 docs have no `state`, and $ne holds for a missing field. */
  upcoming: { $and: [{ $eq: ["$lifecycle", "upcoming"] }, { $ne: ["$state", "removed"] }] },
  /** GameView.fullWhenLastSeen: `tracked.booking` is the evidence, before kickoff closes it. */
  fullWhenLastSeen: { $cond: [IS_V2, { $eq: ["$tracked.booking", "full"] }, { $eq: ["$status", "full"] }] },
  /** GameView.cancelled. */
  cancelled: {
    $cond: [
      IS_V2,
      {
        $or: [
          { $eq: ["$state", "cancelled"] },
          { $and: [{ $eq: ["$state", "removed"] }, has("$milestones.cancelled"), { $not: [has("$milestones.uncancelled")] }] },
        ],
      },
      { $or: [{ $eq: ["$status", "cancelled"] }, { $eq: ["$outcome.finalStatus", "cancelled"] }] },
    ],
  },
  /** GameView.cancelledAt (meaningful only where `cancelled` holds). */
  cancelledAt: { $ifNull: ["$milestones.cancelled.at", { $ifNull: ["$cancelledObservedAt", LAST_SEEN] }] },
} as const;

// -- games: query filters ($match), for the URL's values --------------------------------

/** "Their label": Sports Social's urgency key, by layout. */
export function labelFilter(kind: string): Record<string, unknown> {
  return {
    $or: [
      { schemaVersion: SCHEMA_V2, "sourceData.urgency": kind },
      { schemaVersion: { $ne: SCHEMA_V2 }, status: kind },
    ],
  };
}

/** "When": a lifecycle, where `removed` is a state in v2 and a lifecycle in v1. The
    lifecycles leave removed games out, so "upcoming" lists what `upcoming` counts. */
export function whenFilter(lifecycle: string): Record<string, unknown> {
  return lifecycle === "removed"
    ? { $or: [{ state: "removed" }, { lifecycle: "removed" }] }
    : { lifecycle, state: { $ne: "removed" } };
}

const VENUE_KEY = /^([a-z][a-z0-9_]{0,31}):([A-Za-z0-9._~-]{1,64})$/;

/** A venue key from the URL, or undefined if it is not one. */
export function parseVenueKey(raw: string | undefined): string | undefined {
  return raw && VENUE_KEY.test(raw) ? raw : undefined;
}

/** The games at one venue, in either layout (v1 stored the id as a number). */
export function venueFilter(key: string): Record<string, unknown> {
  const match = VENUE_KEY.exec(key);
  if (!match) return { "venue.key": key };
  const [, source, id] = match;
  if (!/^\d{1,9}$/.test(id)) return { "venue.key": key };
  return { $or: [{ "venue.key": key }, { source, "venue.externalId": Number(id) }] };
}

// -- snapshots ------------------------------------------------------------------------

export interface SnapshotView {
  v2: boolean;
  state?: string;
  booking?: string;
  labelKind?: string;
  label?: string;
  priceCurrentPaise?: number | null;
  priceListPaise?: number | null;
  capacityTotal?: number | null;
  capacityLeft?: number | null;
  booked?: number | null;
  /** What changed, for people: "booking: open → full", or v1's field names. A game's
      first snapshot lists everything it was first seen with. */
  changes: string[];
}

function display(path: string, value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (value instanceof Date) return istDateTime(value);
  if (typeof value === "number" && path.startsWith("price.")) return rupees(value);
  if (Array.isArray(value)) return value.length ? value.map(String).join(", ") : "none";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function raw(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(String).join(",");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/** One change, for people: IST times, rupees, "—" for nothing. */
export function describeChange(change: Change): string {
  return `${change.path}: ${display(change.path, change.from)} → ${display(change.path, change.to)}`;
}

/** A snapshot's changes for a CSV cell: raw values (ISO times, paise), " | " between. */
export function changesCell(s: Pick<SnapshotDoc, "schemaVersion" | "diff" | "changed">): string {
  if (s.schemaVersion !== SCHEMA_V2) return (s.changed ?? []).join(" ");
  return (s.diff ?? []).map((c) => `${c.path}=${raw(c.from)}→${raw(c.to)}`).join(" | ");
}

/** v1 snapshots never stored state or booking: derived from what each one recorded, by
    the same rules as `v1Booking` (a game-page snapshot carries the page's schema.org
    status and availability, a listing one only the label). */
function buildSnapshotView(s: SnapshotDoc): SnapshotView {
  const st = s.state ?? {};
  if (s.schemaVersion === SCHEMA_V2) {
    return {
      v2: true,
      state: st.state,
      booking: st.booking,
      label: st.labels?.[0],
      priceCurrentPaise: st.price?.currentPaise,
      priceListPaise: st.price?.listPaise,
      capacityTotal: st.capacity?.total,
      capacityLeft: st.capacity?.left,
      booked: st.capacity?.booked,
      changes: (s.diff ?? []).map(describeChange),
    };
  }
  const cancelled = st.status === "cancelled" || st.eventStatus === "EventCancelled";
  const known = st.eventStatus === "EventScheduled" || Boolean(st.status);
  const left = st.capacityLeft;
  let booking: Booking | undefined;
  if (typeof left === "number") booking = left === 0 ? "full" : "open";
  else if (st.availability && AVAILABILITY_BOOKING[st.availability]) booking = AVAILABILITY_BOOKING[st.availability];
  else if (st.status) booking = LABEL_BOOKING[st.status];
  return {
    v2: false,
    state: cancelled ? "cancelled" : known ? "scheduled" : undefined,
    booking,
    labelKind: st.status,
    label: st.statusLabel ?? undefined,
    priceCurrentPaise: st.priceCurrentPaise,
    priceListPaise: st.priceListPaise,
    capacityTotal: st.capacityTotal,
    capacityLeft: st.capacityLeft,
    booked: st.booked,
    changes: s.changed ?? [],
  };
}

const snapshotViews = new WeakMap<SnapshotDoc, SnapshotView>();

/** The view of a snapshot, in either layout, computed once per document. */
export function snapshotView(s: SnapshotDoc): SnapshotView {
  let view = snapshotViews.get(s);
  if (!view) {
    view = buildSnapshotView(s);
    snapshotViews.set(s, view);
  }
  return view;
}
