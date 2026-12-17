import type { Column } from "./csv";
import { inr, istIsoTime } from "./format";
import type { GroupRow, RunDoc } from "./queries";
import { changesCell, gameView, snapshotView, type GameDoc, type SnapshotDoc } from "./shape";

/* The columns of each CSV export. Times are written twice: as a UTC instant (for
   machines) and as the IST date/time the game is actually played at (for people).
   Money is a plain rupee number, so a spreadsheet can sum it. Values that differ
   between the scraper's layouts are read through shape.ts, as the pages read them. */

const fillPct = (ratio?: number | null) => (typeof ratio === "number" ? Math.round(ratio * 1000) / 10 : null);

export const GAME_COLUMNS: Column<GameDoc>[] = [
  { header: "source", value: (g) => g.source },
  { header: "game_id", value: (g) => g.externalId },
  { header: "url", value: (g) => g.url },
  { header: "metro", value: (g) => g.metro },
  { header: "city", value: (g) => g.city },
  { header: "date_ist", value: (g) => g.localDate },
  { header: "weekday", value: (g) => g.weekday },
  { header: "start_ist", value: (g) => g.localStart },
  { header: "duration_mins", value: (g) => g.durationMins },
  { header: "end_assumed", value: (g) => g.endsAtAssumed },
  { header: "starts_at_utc", value: (g) => g.startsAt },
  { header: "venue_key", value: (g) => gameView(g).venueKey },
  { header: "venue", value: (g) => g.venue?.name },
  { header: "address", value: (g) => g.venue?.address },
  { header: "lat", value: (g) => g.venue?.geo?.coordinates?.[1] },
  { header: "lng", value: (g) => g.venue?.geo?.coordinates?.[0] },
  { header: "title", value: (g) => g.title },
  { header: "format", value: (g) => g.format },
  { header: "list_price_inr", value: (g) => inr(g.price?.listPaise) },
  { header: "price_inr", value: (g) => inr(g.price?.currentPaise) },
  { header: "seats_total", value: (g) => g.capacity?.total },
  { header: "seats_booked", value: (g) => g.capacity?.booked },
  { header: "seats_left", value: (g) => g.capacity?.left },
  { header: "fill_pct", value: (g) => fillPct(g.fill) },
  { header: "booking_parties", value: (g) => gameView(g).parties },
  { header: "state", value: (g) => gameView(g).state },
  { header: "booking", value: (g) => gameView(g).booking },
  { header: "confirmed", value: (g) => gameView(g).confirmed },
  { header: "their_label_kind", value: (g) => gameView(g).labelKind },
  { header: "their_label", value: (g) => gameView(g).label },
  { header: "lifecycle", value: (g) => g.lifecycle },
  { header: "outcome", value: (g) => gameView(g).outcome?.state },
  { header: "outcome_booked", value: (g) => gameView(g).outcome?.booked },
  { header: "outcome_total", value: (g) => gameView(g).outcome?.capacity },
  { header: "outcome_via", value: (g) => gameView(g).outcome?.via },
  { header: "sold_out_at_utc", value: (g) => g.milestones?.full?.at },
  { header: "cancelled_seen_at_utc", value: (g) => gameView(g).cancelledAt },
  { header: "listed_from_utc", value: (g) => gameView(g).listedFrom },
  { header: "first_seen_utc", value: (g) => g.firstSeenAt },
  { header: "last_seen_utc", value: (g) => gameView(g).lastSeenAt },
  { header: "page_last_read_utc", value: (g) => gameView(g).pageReadAt },
  { header: "confirm_hint_unverified", value: (g) => gameView(g).confirmText },
  { header: "flags", value: (g) => [...(g.quality?.listingFlags ?? []), ...(g.quality?.detailFlags ?? [])].join(" ") },
];

export const SNAPSHOT_COLUMNS: Column<SnapshotDoc & { game: GameDoc }>[] = [
  { header: "source", value: (s) => s.game.source },
  { header: "game_id", value: (s) => s.game.externalId },
  { header: "city", value: (s) => s.game.city },
  { header: "venue", value: (s) => s.game.venue?.name },
  { header: "title", value: (s) => s.game.title },
  { header: "game_date_ist", value: (s) => s.game.localDate },
  { header: "game_start_ist", value: (s) => s.game.localStart },
  { header: "observed_at_utc", value: (s) => s.observedAt },
  { header: "observed_ist", value: (s) => istIsoTime(s.observedAt) },
  { header: "previous_observation_utc", value: (s) => s.prevObservedAt },
  { header: "hours_before_kickoff", value: (s) => Math.round((s.game.startsAt.getTime() - s.observedAt.getTime()) / 36e4) / 10 },
  { header: "via", value: (s) => s.via },
  { header: "changed", value: (s) => (s.changed ?? []).join(" ") },
  { header: "changes", value: (s) => changesCell(s) },
  { header: "state", value: (s) => snapshotView(s).state },
  { header: "booking", value: (s) => snapshotView(s).booking },
  { header: "their_label", value: (s) => snapshotView(s).label },
  { header: "list_price_inr", value: (s) => inr(snapshotView(s).priceListPaise) },
  { header: "price_inr", value: (s) => inr(snapshotView(s).priceCurrentPaise) },
  { header: "seats_total", value: (s) => snapshotView(s).capacityTotal },
  { header: "seats_booked", value: (s) => snapshotView(s).booked },
  { header: "seats_left", value: (s) => snapshotView(s).capacityLeft },
  { header: "run_id", value: (s) => s.runId?.toHexString() },
];

const groupCommon: Column<GroupRow>[] = [
  { header: "games_tracked", value: (r) => r.games },
  { header: "upcoming", value: (r) => r.upcoming },
  { header: "games_with_seat_count", value: (r) => r.read },
  { header: "avg_fill_pct", value: (r) => fillPct(r.avgFill) },
  { header: "median_price_inr", value: (r) => inr(r.medianPrice) },
  { header: "full_when_last_seen", value: (r) => r.soldOut },
  { header: "cancelled", value: (r) => r.cancelled },
  { header: "next_game_utc", value: (r) => r.nextGame },
  { header: "first_seen_utc", value: (r) => r.firstSeen },
  { header: "last_seen_utc", value: (r) => r.lastSeen },
];

export const VENUE_COLUMNS: Column<GroupRow>[] = [
  { header: "source", value: (r) => r.source },
  { header: "venue_key", value: (r) => r._id },
  { header: "venue", value: (r) => r.name },
  { header: "city", value: (r) => r.city },
  { header: "address", value: (r) => r.address },
  { header: "lat", value: (r) => r.lat },
  { header: "lng", value: (r) => r.lng },
  { header: "url", value: (r) => r.url },
  { header: "maps_url", value: (r) => r.mapsUrl },
  ...groupCommon,
];

export const CITY_COLUMNS: Column<GroupRow>[] = [
  { header: "city", value: (r) => r._id },
  { header: "sources", value: (r) => (r.sources ?? []).join(" ") }, // every site counted in the row
  { header: "venues", value: (r) => r.venues },
  ...groupCommon,
];

export const RUN_COLUMNS: Column<RunDoc>[] = [
  { header: "run_id", value: (r) => r._id.toHexString() },
  { header: "source", value: (r) => r.source },
  { header: "trigger", value: (r) => r.trigger },
  { header: "status", value: (r) => r.status },
  { header: "started_utc", value: (r) => r.startedAt },
  { header: "finished_utc", value: (r) => r.finishedAt },
  { header: "duration_min", value: (r) => (typeof r.durationSeconds === "number" ? Math.round(r.durationSeconds / 6) / 10 : null) },
  { header: "requests", value: (r) => r.stats?.fetch?.requests },
  { header: "status_codes", value: (r) => Object.entries(r.stats?.fetch?.byStatus ?? {}).map(([k, v]) => `${k}:${v}`).join(" ") },
  { header: "mean_gap_s", value: (r) => r.stats?.fetch?.meanGapSeconds },
  // A listing part is a city on Sports Social and the whole list on Humans of Football.
  { header: "listing_parts_complete", value: (r) => r.stats?.listing?.partitionsComplete },
  { header: "listing_parts", value: (r) => r.stats?.listing?.partitions },
  { header: "listing_pages", value: (r) => r.stats?.listing?.pages },
  { header: "cards", value: (r) => r.stats?.listing?.cards },
  { header: "new_games", value: (r) => r.stats?.listing?.new },
  { header: "changed_games", value: (r) => r.stats?.listing?.changed },
  { header: "game_pages_read", value: (r) => r.stats?.detail?.fetched },
  { header: "game_pages_failed", value: (r) => r.stats?.detail?.failed },
  { header: "issues", value: (r) => (r.issues ?? []).map((i) => `${i.level}: ${i.message}`).join(" | ") },
  { header: "message", value: (r) => r.message },
];
