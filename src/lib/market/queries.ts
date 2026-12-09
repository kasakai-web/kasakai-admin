import "server-only";
import { ObjectId, type Document } from "mongodb";
import { getMarketDb } from "./db";
import {
  CITY_SORTS, GAME_SORTS, PAGE_SIZE, VENUE_SORTS,
  gameFilter, groupFilter,
  type Dir, type GameQuery, type GroupQuery,
} from "./params";

/* Every read the market viewer makes. Read-only by construction: only find,
   aggregate, distinct and count are called. The shapes mirror what
   kasakai-scraper writes (storage/repository.py). */

export interface VenueRef {
  externalId?: number;
  name?: string;
  slug?: string;
  url?: string;
  mapsUrl?: string;
  address?: string;
  geo?: { coordinates?: [number, number] };
}

export interface GameDoc {
  _id: ObjectId;
  source: string;
  externalId: string;
  internalId?: number;
  url: string;
  sport?: string;
  city: string;
  localDate: string;
  localStart: string;
  weekday: string;
  startsAt: Date;
  endsAt?: Date;
  durationMins?: number;
  title: string;
  format?: string;
  teamSize?: number;
  venue: VenueRef;
  price?: { listPaise?: number | null; currentPaise?: number | null; isFrom?: boolean; pagePaise?: number; pageListPaise?: number };
  capacity?: { total?: number; left?: number; booked?: number; source?: string };
  participants?: { count?: number | null; parties?: number | null };
  status: string;
  statusLabel?: string | null;
  lifecycle: string;
  outcome?: { finalStatus?: string; finalBooked?: number | null; finalTotal?: number | null; capturedAt?: Date; minutesFromStart?: number };
  schemaOrg?: { eventStatus?: string; availability?: string; validFrom?: Date };
  hints?: { confirmText?: string | null };
  quality?: { listingFlags?: string[]; detailFlags?: string[]; provenance?: Record<string, string> };
  firstSeenAt: Date;
  lastSeenAt: Date;
  lastDetailAt?: Date;
  lastListingChangeAt?: Date;
  cancelledObservedAt?: Date;
  missingSince?: Date;
  parserVersion?: string;
  /** Computed per row: booked ÷ total from the game page; null until it is read. */
  fill?: number | null;
}

export interface SnapshotDoc {
  _id: ObjectId;
  gameId: ObjectId;
  externalId: string;
  observedAt: Date;
  prevObservedAt?: Date | null;
  via: "listing" | "detail" | string;
  runId?: ObjectId;
  changed?: string[];
  state: {
    status?: string; statusLabel?: string | null;
    priceListPaise?: number | null; priceCurrentPaise?: number | null;
    capacityTotal?: number | null; capacityLeft?: number | null; booked?: number | null;
    participants?: number | null; eventStatus?: string | null; availability?: string | null;
    confirmText?: string | null; startsAt?: Date;
  };
}

export interface GroupRow {
  _id: string | number | null;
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
const IS_CANCELLED = {
  $or: [{ $eq: ["$status", "cancelled"] }, { $eq: ["$outcome.finalStatus", "cancelled"] }],
};
const ONE_IF = (cond: unknown) => ({ $cond: [cond, 1, 0] });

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

// -- games --------------------------------------------------------------------------

function gamePipeline(q: GameQuery): Document[] {
  return [
    { $match: gameFilter(q) },
    { $addFields: { fill: FILL } },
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
            { $addFields: { fill: FILL } },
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
          pipeline: [{ $project: { externalId: 1, city: 1, title: 1, startsAt: 1, localDate: 1, localStart: 1, venue: 1 } }],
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
  venues: { id: number; name: string; city: string }[];
}

export async function filterOptions(): Promise<FilterOptions> {
  const col = await games();
  const [cities, formats, venues] = await Promise.all([
    col.distinct("city"),
    col.distinct("format"),
    col
      .aggregate<{ _id: number; name: string; city: string }>([
        { $match: { "venue.externalId": { $type: "number" } } },
        { $group: { _id: "$venue.externalId", name: { $first: "$venue.name" }, city: { $first: "$city" } } },
        { $sort: { city: 1, name: 1 } },
      ])
      .toArray(),
  ]);
  return {
    cities: (cities as string[]).filter(Boolean).sort(),
    formats: (formats as (string | null)[]).filter((f): f is string => Boolean(f)).sort(),
    venues: venues.map((v) => ({ id: v._id, name: v.name ?? `Venue ${v._id}`, city: v.city })),
  };
}

// -- venue and city roll-ups ---------------------------------------------------------

function rollUp(by: "venue" | "city"): Document {
  const common = {
    games: { $sum: 1 },
    upcoming: { $sum: ONE_IF({ $eq: ["$lifecycle", "upcoming"] }) },
    read: { $sum: ONE_IF({ $ne: ["$fill", null] }) },
    avgFill: { $avg: "$fill" }, // $avg skips nulls: games not yet read don't count as empty
    medianPrice: { $median: { input: "$price.currentPaise", method: "approximate" } },
    soldOut: { $sum: ONE_IF({ $eq: ["$status", "full"] }) },
    cancelled: { $sum: ONE_IF(IS_CANCELLED) },
    firstSeen: { $min: "$firstSeenAt" },
    lastSeen: { $max: "$lastSeenAt" },
    nextGame: { $min: { $cond: [{ $eq: ["$lifecycle", "upcoming"] }, "$startsAt", null] } },
  };
  if (by === "city") {
    return { $group: { _id: "$city", venueIds: { $addToSet: "$venue.externalId" }, ...common } };
  }
  return {
    $group: {
      _id: "$venue.externalId",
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
  return (await games())
    .aggregate<GroupRow>([
      { $match: groupFilter(q) },
      { $sort: { lastSeenAt: 1 } }, // so $last picks the most recent name and links
      { $addFields: { fill: FILL } },
      rollUp(by),
      ...(by === "city" ? [{ $addFields: { venues: { $size: "$venueIds" } } }, { $project: { venueIds: 0 } }] : []),
      ...sortStages(sorts[q.sort], q.dir, { upcoming: -1, games: -1, _id: 1 }),
    ])
    .toArray();
}

export const venueRows = (q: GroupQuery<keyof typeof VENUE_SORTS>) => groups("venue", q, VENUE_SORTS);
export const cityRows = (q: GroupQuery<keyof typeof CITY_SORTS>) => groups("city", q, CITY_SORTS);

/** How many games start in each weekday × IST kick-off hour: when the market plays. */
export async function kickoffGrid(city?: string): Promise<{ weekday: string; hour: string; games: number }[]> {
  return (await games())
    .aggregate<{ _id: { weekday: string; hour: string }; games: number }>([
      { $match: groupFilter({ city }) },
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
  lastRun: RunDoc | null;
  lastFinished: RunDoc | null;
  nextRunAt?: Date;
  circuit?: { state?: string; until?: Date; reason?: string };
}

export async function overview(now: Date = new Date()): Promise<Overview> {
  const db = await getMarketDb();
  const col = db.collection<GameDoc>("games");
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const fortnightAgo = new Date(now.getTime() - 14 * 86_400_000);
  const [totals] = await col
    .aggregate<Omit<Overview, "addedPerDay" | "lastRun" | "lastFinished" | "nextRunAt" | "circuit" | "citiesLive" | "venues"> & {
      cities: string[];
      venueIds: number[];
    }>([
      { $addFields: { fill: FILL, up: { $eq: ["$lifecycle", "upcoming"] } } },
      {
        $group: {
          _id: null,
          games: { $sum: 1 },
          upcoming: { $sum: ONE_IF("$up") },
          cities: { $addToSet: { $cond: ["$up", "$city", "$$REMOVE"] } },
          venueIds: { $addToSet: "$venue.externalId" },
          readUpcoming: { $sum: ONE_IF({ $and: ["$up", { $ne: ["$fill", null] }] }) },
          avgFillUpcoming: { $avg: { $cond: ["$up", "$fill", null] } },
          soldOutUpcoming: { $sum: ONE_IF({ $and: ["$up", { $eq: ["$status", "full"] }] }) },
          cancelled7d: {
            $sum: ONE_IF({ $and: [IS_CANCELLED, { $gte: [{ $ifNull: ["$cancelledObservedAt", "$lastSeenAt"] }, weekAgo] }] }),
          },
        },
      },
    ])
    .toArray();
  const [addedPerDay, lastRun, lastFinished, state] = await Promise.all([
    col
      .aggregate<{ _id: string; games: number }>([
        { $match: { firstSeenAt: { $gte: fortnightAgo } } },
        { $group: { _id: { $dateToString: { date: "$firstSeenAt", format: "%Y-%m-%d", timezone: "Asia/Kolkata" } }, games: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    db.collection<RunDoc>("scrape_runs").findOne({}, { sort: { startedAt: -1 } }),
    db.collection<RunDoc>("scrape_runs").findOne({ status: { $ne: "running" } }, { sort: { startedAt: -1 } }),
    db.collection<{ _id: string; nextRunAt?: Date; circuit?: Overview["circuit"] }>("source_state").findOne({}),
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
    lastRun,
    lastFinished,
    nextRunAt: state?.nextRunAt,
    circuit: state?.circuit,
  };
}

// -- runs ---------------------------------------------------------------------------

export async function listRuns(page: number): Promise<{ total: number; rows: RunDoc[] }> {
  const col = (await getMarketDb()).collection<RunDoc>("scrape_runs");
  const [total, rows] = await Promise.all([
    col.countDocuments({}),
    col.find({}).sort({ startedAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).toArray(),
  ]);
  return { total, rows };
}

export async function streamRuns(): Promise<AsyncIterable<RunDoc>> {
  return (await getMarketDb()).collection<RunDoc>("scrape_runs").find({}).sort({ startedAt: -1 });
}
