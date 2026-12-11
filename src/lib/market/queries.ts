import "server-only";
import { ObjectId, type Document } from "mongodb";
import { getMarketDb } from "./db";
import {
  CITY_SORTS, GAME_SORTS, PAGE_SIZE, STATUSES, VENUE_SORTS,
  gameFilter, groupFilter, parseSite, runFilter,
  type Dir, type GameQuery, type GroupQuery, type RunQuery,
} from "./params";
import { EXPR, SCHEMA_V2, type GameDoc, type SnapshotDoc } from "./shape";

/* Every read the market viewer makes. Read-only by construction: only find,
   aggregate, distinct and count are called. The document shapes, in both of the
   scraper's layouts, and every rule that depends on them are in shape.ts.

   Every read takes the site (the scraper's source key) the page is showing, or none
   for every site: the scraper keeps all sites in the same collections, one `source`
   field apart. */

export type { GameDoc, SnapshotDoc, VenueRef } from "./shape";

export interface GroupRow {
  _id: string | null; // the venue key ("<source>:<id>") or the city
  source?: string; // venues: the site the venue is listed on
  sources?: string[]; // cities: every site with games there
  name?: string;
  city?: string;
  url?: string;
  mapsUrl?: string;
  address?: string;
  lat?: number;
  lng?: number;
  games: number;
  upcoming: number;
  read: number;
  venues?: number;
  avgFill: number | null;
  medianPrice: number | null;
  soldOut: number;
  cancelled: number;
  firstSeen?: Date;
  lastSeen?: Date;
  nextGame?: Date | null;
}

export interface RunDoc {
  _id: ObjectId;
  source: string;
  trigger: string;
  status: string;
  startedAt: Date;
  finishedAt?: Date;
  durationSeconds?: number;
  message?: string | null;
  issues?: { key: string; level: string; message: string }[];
  stats?: {
    fetch?: { requests?: number; byStatus?: Record<string, number>; meanGapSeconds?: number; bytes?: number; retries?: number };
    listing?: { partitions?: number; partitionsComplete?: number; pages?: number; cards?: number; new?: number; changed?: number; markedMissing?: number };
    detail?: { due?: number; fetched?: number; failed?: number };
  };
}

// -- shared expressions -----------------------------------------------------------

const FILL = {
  $cond: [{ $gt: ["$capacity.total", 0] }, { $divide: ["$capacity.booked", "$capacity.total"] }, null],
};
const ONE_IF = (cond: unknown) => ({ $cond: [cond, 1, 0] });
const ofSite = (site?: string) => (site ? { source: site } : {});

/** Sort with missing values LAST in both directions (MongoDB puts null first). */
function sortStages(field: string, dir: Dir, tieBreak: Record<string, 1 | -1>): Document[] {
  const sort: Record<string, 1 | -1> = { _hasValue: -1, [field]: dir };
  for (const [key, value] of Object.entries(tieBreak)) if (!(key in sort)) sort[key] = value;
  return [
    { $addFields: { _hasValue: { $cond: [{ $eq: [{ $ifNull: [`$${field}`, null] }, null] }, 0, 1] } } },
    { $sort: sort },
    { $project: { _hasValue: 0 } },
  ];
}

const games = async () => (await getMarketDb()).collection<GameDoc>("games");

// -- sites --------------------------------------------------------------------------

/** Every site the scraper has data or a schedule for, as source keys. */
export async function listSites(): Promise<string[]> {
  const db = await getMarketDb();
  const [withGames, scheduled] = await Promise.all([
    db.collection<GameDoc>("games").distinct("source"),
    db.collection<{ _id: string }>("source_state").distinct("_id"),
  ]);
  const keys = [...withGames, ...scheduled].filter((k): k is string => typeof k === "string" && parseSite(k) === k);
  return [...new Set(keys)].sort();
}

// -- games --------------------------------------------------------------------------

// Per-row values a game table sorts on.
const GAME_FIELDS = { $addFields: { fill: FILL, pageReadAt: EXPR.pageReadAt } };

function gamePipeline(q: GameQuery): Document[] {
  return [
    { $match: gameFilter(q) },
    GAME_FIELDS,
    ...sortStages(GAME_SORTS[q.sort], q.dir, { startsAt: 1, _id: 1 }),
  ];
}

export async function listGames(q: GameQuery): Promise<{ total: number; rows: GameDoc[] }> {
  const [result] = await (await games())
    .aggregate<{ total: { n: number }[]; rows: GameDoc[] }>([
      { $match: gameFilter(q) },
      {
        $facet: {
          total: [{ $count: "n" }],
          rows: [
            GAME_FIELDS,
            ...sortStages(GAME_SORTS[q.sort], q.dir, { startsAt: 1, _id: 1 }),
            { $skip: (q.page - 1) * PAGE_SIZE },
            { $limit: PAGE_SIZE },
          ],
        },
      },
    ])
    .toArray();
  return { total: result?.total[0]?.n ?? 0, rows: result?.rows ?? [] };
}

/** Every matching game, for the CSV export: a cursor, never an array. */
export async function streamGames(q: GameQuery): Promise<AsyncIterable<GameDoc>> {
  return (await games()).aggregate<GameDoc>(gamePipeline(q), { allowDiskUse: true });
}

export async function getGame(id: string): Promise<GameDoc | null> {
  if (!ObjectId.isValid(id) || !/^[a-f\d]{24}$/i.test(id)) return null;
  const [game] = await (await games())
    .aggregate<GameDoc>([{ $match: { _id: new ObjectId(id) } }, { $addFields: { fill: FILL } }])
    .toArray();
  return game ?? null;
}

export async function gameSnapshots(gameId: ObjectId): Promise<SnapshotDoc[]> {
  const db = await getMarketDb();
  return db.collection<SnapshotDoc>("game_snapshots").find({ gameId }).sort({ observedAt: 1 }).toArray();
}

/** Snapshots of every game matching the filter, oldest first, each with its game's
    descriptive fields: the long-format history an analyst builds fill curves from. */
export async function streamSnapshots(
  q: GameQuery | { gameId: ObjectId },
): Promise<AsyncIterable<SnapshotDoc & { game: GameDoc }>> {
  const db = await getMarketDb();
  const matched =
    "gameId" in q
      ? [q.gameId]
      : (await db.collection<GameDoc>("games").find(gameFilter(q), { projection: { _id: 1 } }).toArray()).map((g) => g._id);
  return db.collection<SnapshotDoc>("game_snapshots").aggregate<SnapshotDoc & { game: GameDoc }>(
    [
      { $match: { gameId: { $in: matched } } },
      { $sort: { gameId: 1, observedAt: 1 } },
      {
        $lookup: {
          from: "games",
          localField: "gameId",
          foreignField: "_id",
          as: "game",
          pipeline: [{ $project: { source: 1, externalId: 1, city: 1, title: 1, startsAt: 1, localDate: 1, localStart: 1, venue: 1 } }],
        },
      },
      { $unwind: "$game" },
    ],
    { allowDiskUse: true },
  );
}

export interface FilterOptions {
  cities: string[];
  formats: string[];
  venues: { id: string; name: string; city: string }[]; // id: the venue key
  /** The label kinds this site's games carry, in STATUSES order. */
  labels: string[];
}

export async function filterOptions(site?: string): Promise<FilterOptions> {
  const col = await games();
  const where = ofSite(site);
  const [cities, formats, venues, v2Labels, v1Labels] = await Promise.all([
    col.distinct("city", where),
    col.distinct("format", where),
    col
      .aggregate<{ _id: string; name: string; city: string }>([
        { $match: where },
        { $group: { _id: EXPR.venueKey, name: { $first: "$venue.name" }, city: { $first: "$city" } } },
        { $match: { _id: { $type: "string" } } },
        { $sort: { city: 1, name: 1 } },
      ])
      .toArray(),
    // The same two places labelFilter looks: v2's urgency key, v1's status.
    col.distinct("sourceData.urgency", { ...where, schemaVersion: SCHEMA_V2 }),
    col.distinct("status", { ...where, schemaVersion: { $ne: SCHEMA_V2 } }),
  ]);
  const present = new Set<unknown>([...v2Labels, ...v1Labels]);
  return {
    cities: (cities as string[]).filter(Boolean).sort(),
    formats: (formats as (string | null)[]).filter((f): f is string => Boolean(f)).sort(),
    venues: venues.map((v) => ({ id: v._id, name: v.name ?? `Venue ${v._id}`, city: v.city })),
    labels: STATUSES.filter((s) => present.has(s)),
  };
}

// -- venue and city roll-ups ---------------------------------------------------------

function rollUp(by: "venue" | "city"): Document {
  const common = {
    games: { $sum: 1 },
    upcoming: { $sum: ONE_IF(EXPR.upcoming) },
    read: { $sum: ONE_IF({ $ne: ["$fill", null] }) },
    avgFill: { $avg: "$fill" }, // $avg skips nulls: games not yet read don't count as empty
    medianPrice: { $median: { input: "$price.currentPaise", method: "approximate" } },
    soldOut: { $sum: ONE_IF(EXPR.fullWhenLastSeen) },
    cancelled: { $sum: ONE_IF(EXPR.cancelled) },
    firstSeen: { $min: "$firstSeenAt" },
    lastSeen: { $max: "$lastSeen" },
    nextGame: { $min: { $cond: [EXPR.upcoming, "$startsAt", null] } },
  };
  if (by === "city") {
    return { $group: { _id: "$city", venueIds: { $addToSet: "$venueKey" }, sources: { $addToSet: "$source" }, ...common } };
  }
  return {
    $group: {
      _id: "$venueKey",
      source: { $last: "$source" }, // one site per venue key: the key starts with it
      name: { $last: "$venue.name" },
      city: { $last: "$city" },
      url: { $last: "$venue.url" },
      mapsUrl: { $last: "$venue.mapsUrl" },
      address: { $last: "$venue.address" },
      lng: { $last: { $arrayElemAt: ["$venue.geo.coordinates", 0] } },
      lat: { $last: { $arrayElemAt: ["$venue.geo.coordinates", 1] } },
      ...common,
    },
  };
}

async function groups<S extends string>(
  by: "venue" | "city",
  q: GroupQuery<S>,
  sorts: Record<S, string>,
): Promise<GroupRow[]> {
  const rows = await (await games())
    .aggregate<GroupRow>([
      { $match: groupFilter(q) },
      { $addFields: { fill: FILL, lastSeen: EXPR.lastSeen, venueKey: EXPR.venueKey } },
      { $sort: { lastSeen: 1 } }, // so $last picks the most recent name and links
      rollUp(by),
      ...(by === "city" ? [{ $addFields: { venues: { $size: "$venueIds" } } }, { $project: { venueIds: 0 } }] : []),
      ...sortStages(sorts[q.sort], q.dir, { upcoming: -1, games: -1, _id: 1 }),
    ])
    .toArray();
  for (const row of rows) row.sources?.sort(); // $addToSet keeps no order
  return rows;
}

export const venueRows = (q: GroupQuery<keyof typeof VENUE_SORTS>) => groups("venue", q, VENUE_SORTS);
export const cityRows = (q: GroupQuery<keyof typeof CITY_SORTS>) => groups("city", q, CITY_SORTS);

/** How many games start in each weekday × IST kick-off hour: when the market plays. */
export async function kickoffGrid(q: { site?: string; city?: string }): Promise<{ weekday: string; hour: string; games: number }[]> {
  return (await games())
    .aggregate<{ _id: { weekday: string; hour: string }; games: number }>([
      { $match: groupFilter(q) },
      { $group: { _id: { weekday: "$weekday", hour: { $substrBytes: ["$localStart", 0, 2] } }, games: { $sum: 1 } } },
    ])
    .toArray()
    .then((rows) => rows.map((r) => ({ weekday: r._id.weekday, hour: r._id.hour, games: r.games })));
}

// -- overview ---------------------------------------------------------------------

export interface Overview {
  games: number;
  upcoming: number;
  citiesLive: number;
  venues: number;
  readUpcoming: number;
  avgFillUpcoming: number | null;
  soldOutUpcoming: number;
  cancelled7d: number;
  addedPerDay: { day: string; games: number }[];
}

/** The market's headline numbers: one site's, or every site's together. */
export async function overview(site?: string, now: Date = new Date()): Promise<Overview> {
  const col = await games();
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const fortnightAgo = new Date(now.getTime() - 14 * 86_400_000);
  const [[totals], addedPerDay] = await Promise.all([
    col
      .aggregate<Omit<Overview, "addedPerDay" | "citiesLive" | "venues"> & { cities: string[]; venueIds: (string | null)[] }>([
        { $match: ofSite(site) },
        { $addFields: { fill: FILL, up: EXPR.upcoming, venueKey: EXPR.venueKey } },
        {
          $group: {
            _id: null,
            games: { $sum: 1 },
            upcoming: { $sum: ONE_IF("$up") },
            cities: { $addToSet: { $cond: ["$up", "$city", "$$REMOVE"] } },
            venueIds: { $addToSet: "$venueKey" },
            readUpcoming: { $sum: ONE_IF({ $and: ["$up", { $ne: ["$fill", null] }] }) },
            avgFillUpcoming: { $avg: { $cond: ["$up", "$fill", null] } },
            soldOutUpcoming: { $sum: ONE_IF({ $and: ["$up", EXPR.fullWhenLastSeen] }) },
            cancelled7d: { $sum: ONE_IF({ $and: [EXPR.cancelled, { $gte: [EXPR.cancelledAt, weekAgo] }] }) },
          },
        },
      ])
      .toArray(),
    col
      .aggregate<{ _id: string; games: number }>([
        { $match: { ...ofSite(site), firstSeenAt: { $gte: fortnightAgo } } },
        { $group: { _id: { $dateToString: { date: "$firstSeenAt", format: "%Y-%m-%d", timezone: "Asia/Kolkata" } }, games: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
  ]);
  return {
    games: totals?.games ?? 0,
    upcoming: totals?.upcoming ?? 0,
    citiesLive: totals?.cities.length ?? 0,
    venues: totals?.venueIds.filter((v) => v !== null).length ?? 0,
    readUpcoming: totals?.readUpcoming ?? 0,
    avgFillUpcoming: totals?.avgFillUpcoming ?? null,
    soldOutUpcoming: totals?.soldOutUpcoming ?? 0,
    cancelled7d: totals?.cancelled7d ?? 0,
    addedPerDay: addedPerDay.map((d) => ({ day: d._id, games: d.games })),
  };
}

/** One site's scraper: its runs and its schedule are its own (the scraper runs every
    site in its own thread, with its own cadence and circuit breaker). */
export interface ScraperStatus {
  source: string;
  lastRun: RunDoc | null;
  lastFinished: RunDoc | null;
  nextRunAt?: Date;
  circuit?: { state?: string; until?: Date; reason?: string };
}

export async function scraperStatus(site?: string): Promise<ScraperStatus[]> {
  const db = await getMarketDb();
  const runs = db.collection<RunDoc>("scrape_runs");
  const states = db.collection<{ _id: string; nextRunAt?: Date; circuit?: ScraperStatus["circuit"] }>("source_state");
  const sources = site ? [site] : await listSites();
  return Promise.all(
    sources.map(async (source) => {
      const [lastRun, lastFinished, state] = await Promise.all([
        runs.findOne({ source }, { sort: { startedAt: -1 } }),
        runs.findOne({ source, status: { $ne: "running" } }, { sort: { startedAt: -1 } }),
        states.findOne({ _id: source }),
      ]);
      return { source, lastRun, lastFinished, nextRunAt: state?.nextRunAt, circuit: state?.circuit };
    }),
  );
}

// -- runs ---------------------------------------------------------------------------

export async function listRuns(q: RunQuery): Promise<{ total: number; rows: RunDoc[] }> {
  const col = (await getMarketDb()).collection<RunDoc>("scrape_runs");
  const filter = runFilter(q);
  const [total, rows] = await Promise.all([
    col.countDocuments(filter),
    col.find(filter).sort({ startedAt: -1 }).skip((q.page - 1) * PAGE_SIZE).limit(PAGE_SIZE).toArray(),
  ]);
  return { total, rows };
}

export async function streamRuns(q: Pick<RunQuery, "site">): Promise<AsyncIterable<RunDoc>> {
  return (await getMarketDb()).collection<RunDoc>("scrape_runs").find(runFilter(q)).sort({ startedAt: -1 });
}
