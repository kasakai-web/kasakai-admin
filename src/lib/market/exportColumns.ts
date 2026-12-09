import type { Column } from "./csv";
import { inr, istIsoTime } from "./format";
import type { GameDoc, GroupRow, RunDoc, SnapshotDoc } from "./queries";

/* The columns of each CSV export. Times are written twice: as a UTC instant (for
   machines) and as the IST date/time the game is actually played at (for people).
   Money is a plain rupee number, so a spreadsheet can sum it. */

const fillPct = (ratio?: number | null) => (typeof ratio === "number" ? Math.round(ratio * 1000) / 10 : null);

export const GAME_COLUMNS: Column<GameDoc>[] = [
  { header: "source", value: (g) => g.source },
  { header: "game_id", value: (g) => g.externalId },
  { header: "url", value: (g) => g.url },
  { header: "city", value: (g) => g.city },
  { header: "date_ist", value: (g) => g.localDate },
  { header: "weekday", value: (g) => g.weekday },
  { header: "start_ist", value: (g) => g.localStart },
  { header: "duration_mins", value: (g) => g.durationMins },
  { header: "starts_at_utc", value: (g) => g.startsAt },
  { header: "venue_id", value: (g) => g.venue?.externalId },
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
  { header: "booking_parties", value: (g) => g.participants?.parties },
  { header: "status", value: (g) => g.status },
  { header: "their_label", value: (g) => g.statusLabel },
  { header: "lifecycle", value: (g) => g.lifecycle },
  { header: "outcome", value: (g) => g.outcome?.finalStatus },
  { header: "outcome_booked", value: (g) => g.outcome?.finalBooked },
  { header: "outcome_total", value: (g) => g.outcome?.finalTotal },
  { header: "cancelled_seen_at_utc", value: (g) => g.cancelledObservedAt },
  { header: "listed_from_utc", value: (g) => g.schemaOrg?.validFrom },
  { header: "first_seen_utc", value: (g) => g.firstSeenAt },
  { header: "last_seen_utc", value: (g) => g.lastSeenAt },
  { header: "page_last_read_utc", value: (g) => g.lastDetailAt },
  { header: "confirm_hint_unverified", value: (g) => g.hints?.confirmText },
  { header: "flags", value: (g) => [...(g.quality?.listingFlags ?? []), ...(g.quality?.detailFlags ?? [])].join(" ") },
];

export const SNAPSHOT_COLUMNS: Column<SnapshotDoc & { game: GameDoc }>[] = [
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
  { header: "status", value: (s) => s.state.status },
  { header: "their_label", value: (s) => s.state.statusLabel },
  { header: "list_price_inr", value: (s) => inr(s.state.priceListPaise) },
  { header: "price_inr", value: (s) => inr(s.state.priceCurrentPaise) },
  { header: "seats_total", value: (s) => s.state.capacityTotal },
  { header: "seats_booked", value: (s) => s.state.booked },
  { header: "seats_left", value: (s) => s.state.capacityLeft },
  { header: "event_status", value: (s) => s.state.eventStatus },
  { header: "availability", value: (s) => s.state.availability },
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
  { header: "venue_id", value: (r) => r._id },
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
  { header: "venues", value: (r) => r.venues },
  ...groupCommon,
];

export const RUN_COLUMNS: Column<RunDoc>[] = [
  { header: "run_id", value: (r) => r._id.toHexString() },
  { header: "trigger", value: (r) => r.trigger },
  { header: "status", value: (r) => r.status },
  { header: "started_utc", value: (r) => r.startedAt },
  { header: "finished_utc", value: (r) => r.finishedAt },
  { header: "duration_min", value: (r) => (typeof r.durationSeconds === "number" ? Math.round(r.durationSeconds / 6) / 10 : null) },
  { header: "requests", value: (r) => r.stats?.fetch?.requests },
  { header: "status_codes", value: (r) => Object.entries(r.stats?.fetch?.byStatus ?? {}).map(([k, v]) => `${k}:${v}`).join(" ") },
  { header: "mean_gap_s", value: (r) => r.stats?.fetch?.meanGapSeconds },
  { header: "cities_complete", value: (r) => r.stats?.listing?.partitionsComplete },
  { header: "cities", value: (r) => r.stats?.listing?.partitions },
  { header: "listing_pages", value: (r) => r.stats?.listing?.pages },
  { header: "cards", value: (r) => r.stats?.listing?.cards },
  { header: "new_games", value: (r) => r.stats?.listing?.new },
  { header: "changed_games", value: (r) => r.stats?.listing?.changed },
  { header: "game_pages_read", value: (r) => r.stats?.detail?.fetched },
  { header: "game_pages_failed", value: (r) => r.stats?.detail?.failed },
  { header: "issues", value: (r) => (r.issues ?? []).map((i) => `${i.level}: ${i.message}`).join(" | ") },
  { header: "message", value: (r) => r.message },
];
