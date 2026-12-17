import { test } from "node:test";
import assert from "node:assert/strict";
import type { ObjectId } from "mongodb";
import { istDateTime, sourceName } from "./format.ts";
import {
  changesCell, describeChange, gameView, siteFields, snapshotView, venueKeyOf, type GameDoc, type SnapshotDoc,
} from "./shape.ts";

const id = (n: number) => ({ toHexString: () => String(n) }) as unknown as ObjectId;
const at = (hhmm: string) => new Date(`2026-12-07T${hhmm}:00Z`);

/** A Sports Social game as v1 stored it (fields from tests/fixtures/v1 in the scraper). */
function v1Game(over: Partial<GameDoc> = {}): GameDoc {
  return {
    _id: id(1),
    source: "sportssocial",
    externalId: "ec9ef542-b379-4029-8",
    url: "https://sportssocial.in/details/ec9ef542",
    title: "Four Lions (6v6)",
    city: "Pune",
    localDate: "2026-12-07",
    localStart: "21:00",
    weekday: "Mon",
    startsAt: at("15:30"),
    venue: { externalId: 67, name: "Four Lions" },
    capacity: { total: 12, left: 1, booked: 11 },
    lifecycle: "upcoming",
    firstSeenAt: at("06:00"),
    status: "few_left",
    statusLabel: "Few Players Left",
    participants: { count: 11, parties: 1 },
    schemaOrg: { availability: "InStock", validFrom: at("01:00") },
    hints: { confirmText: "4/12 Confirm" },
    lastSeenAt: at("09:00"),
    lastDetailAt: at("08:00"),
    ...over,
  };
}

/** The same game after `migrate-v2` and a later v2 run: the v1 fields are stale. */
function converted(over: Partial<GameDoc> = {}): GameDoc {
  return v1Game({
    schemaVersion: 2,
    venue: { key: "sportssocial:67", externalId: "67", name: "Four Lions" },
    capacity: { total: 12, left: 0, booked: 12 },
    state: "scheduled",
    booking: "full",
    tracked: { booking: "full" },
    labels: ["Full"],
    sourceData: { urgency: "full", parties: 2, confirmText: null, validFrom: at("02:00") },
    milestones: { listed: { at: at("06:00") }, full: { at: at("10:00"), after: at("09:00") } },
    presence: { lastListedAt: at("11:00") },
    detail: { lastAt: at("10:00") },
    ...over,
  });
}

/** A game the v2 code first saw: no v1 fields at all. */
function v2Game(over: Partial<GameDoc> = {}): GameDoc {
  const { status, statusLabel, participants, schemaOrg, hints, lastSeenAt, lastDetailAt, ...rest } = converted();
  void [status, statusLabel, participants, schemaOrg, hints, lastSeenAt, lastDetailAt];
  return { ...rest, ...over };
}

test("a v1 game reads as it always did, with booking derived the way v2 derives it", () => {
  const v = gameView(v1Game());
  assert.equal(v.v2, false);
  assert.equal(v.state, "scheduled");
  assert.equal(v.booking, "open"); // a seat left
  assert.equal(v.labelKind, "few_left");
  assert.equal(v.label, "Few Players Left");
  assert.equal(v.when, "upcoming");
  assert.equal(v.upcoming, true);
  assert.equal(v.fullWhenLastSeen, false);
  assert.equal(v.venueKey, "sportssocial:67");
  assert.deepEqual([v.pageReadAt, v.lastSeenAt, v.listedFrom], [at("08:00"), at("09:00"), at("01:00")]);
  assert.equal(v.parties, 1);
  assert.equal(v.confirmText, "4/12 Confirm");
  assert.deepEqual(v.milestones, []);
});

test("v1 booking: kickoff closes it, then seats, then availability, then the label", () => {
  assert.equal(gameView(v1Game({ lifecycle: "started" })).booking, "closed");
  assert.equal(gameView(v1Game({ capacity: { total: 12, left: 0 } })).booking, "full");
  const noSeats = { capacity: undefined };
  assert.equal(gameView(v1Game({ ...noSeats, schemaOrg: { availability: "SoldOut" } })).booking, "full");
  assert.equal(gameView(v1Game({ ...noSeats, schemaOrg: undefined, status: "full" })).booking, "full");
  assert.equal(gameView(v1Game({ ...noSeats, schemaOrg: undefined, status: "cancelled" })).booking, undefined);
});

test("v1 cancelled and removed", () => {
  const cancelled = gameView(v1Game({ status: "cancelled", cancelledObservedAt: at("07:00") }));
  assert.deepEqual([cancelled.state, cancelled.cancelled, cancelled.when], ["cancelled", true, "cancelled"]);
  assert.deepEqual(cancelled.cancelledAt, at("07:00"));
  // The label moved on but the outcome was frozen cancelled.
  assert.equal(gameView(v1Game({ status: "open", outcome: { finalStatus: "cancelled" } })).cancelled, true);
  const removed = gameView(v1Game({ lifecycle: "removed" }));
  assert.deepEqual([removed.state, removed.when, removed.upcoming], ["removed", "removed", false]);
});

test("a converted game follows its v2 fields, never the stale v1 ones", () => {
  const v = gameView(converted());
  assert.equal(v.v2, true);
  assert.equal(v.booking, "full");
  assert.equal(v.labelKind, "full"); // v1 `status` still says few_left
  assert.equal(v.label, "Full");
  assert.equal(v.fullWhenLastSeen, true);
  assert.equal(v.venueKey, "sportssocial:67");
  assert.deepEqual([v.pageReadAt, v.lastSeenAt, v.listedFrom], [at("10:00"), at("11:00"), at("02:00")]);
  assert.equal(v.parties, 2);
  assert.equal(v.confirmText, "4/12 Confirm"); // v2 has none (null), so the v1 hint shows
  const outcome = gameView(converted({
    outcome: { finalState: "scheduled", finalBooked: 12, finalCapacity: 12, via: "final_read", finalStatus: "few_left", finalTotal: 99 },
  })).outcome;
  assert.deepEqual(outcome, { state: "scheduled", booked: 12, capacity: 12, left: undefined, via: "final_read" });
});

test("a v2 game with no v1 fields", () => {
  const v = gameView(v2Game());
  assert.deepEqual([v.state, v.booking, v.labelKind, v.venueKey], ["scheduled", "full", "full", "sportssocial:67"]);
  assert.deepEqual(v.milestones.map((m) => m.name), ["listed", "full"]);
  assert.deepEqual(v.milestones[1], { name: "full", at: at("10:00"), after: at("09:00") });
});

test("v2: booking reads closed from kickoff, and is unknown until something says", () => {
  assert.equal(gameView(v2Game({ lifecycle: "started", booking: "closed" })).booking, "closed");
  assert.equal(gameView(v2Game({ lifecycle: "ended", booking: undefined })).booking, "closed");
  assert.equal(gameView(v2Game({ booking: undefined })).booking, undefined);
  // A game full at kickoff still counts as full when last seen.
  assert.equal(gameView(v2Game({ lifecycle: "ended", booking: "closed" })).fullWhenLastSeen, true);
});

test("v2 cancelled: the state, or removed after being seen cancelled", () => {
  const cancelledAt = { at: at("12:00"), after: at("11:00") };
  const cancelled = gameView(v2Game({ state: "cancelled", milestones: { cancelled: cancelledAt } }));
  assert.deepEqual([cancelled.cancelled, cancelled.when, cancelled.cancelledAt], [true, "cancelled", at("12:00")]);
  const deleted = gameView(v2Game({ state: "removed", milestones: { cancelled: cancelledAt } }));
  assert.deepEqual([deleted.cancelled, deleted.state, deleted.when, deleted.upcoming], [true, "removed", "cancelled", false]);
  const reinstated = gameView(v2Game({ state: "removed", milestones: { cancelled: cancelledAt, uncancelled: { at: at("13:00") } } }));
  assert.deepEqual([reinstated.cancelled, reinstated.when], [false, "removed"]);
  assert.equal(gameView(v2Game({ state: "removed", milestones: {} })).cancelled, false);
  assert.equal(gameView(v2Game({ state: "postponed" })).when, "postponed");
});

test("a view is computed once per document", () => {
  const game = v2Game();
  assert.equal(gameView(game), gameView(game));
});

test("venue keys", () => {
  assert.equal(venueKeyOf({ source: "hof", venue: { key: "hof:9" } }), "hof:9");
  assert.equal(venueKeyOf({ source: "sportssocial", venue: { externalId: 67 } }), "sportssocial:67");
  assert.equal(venueKeyOf({ source: "sportssocial", venue: {} }), undefined);
});

function snap(over: Partial<SnapshotDoc>): SnapshotDoc {
  return { _id: id(9), gameId: id(1), externalId: "g", observedAt: at("10:00"), prevObservedAt: at("09:00"), via: "detail", state: {}, ...over };
}

test("a v2 snapshot reads its nested state and says what changed", () => {
  const s = snap({
    schemaVersion: 2,
    state: {
      state: "scheduled", booking: "full", labels: ["Full"],
      price: { currentPaise: 14900, listPaise: 19900 }, capacity: { total: 12, left: 0, booked: 12 },
    },
    diff: [
      { path: "booking", from: "open", to: "full" },
      { path: "price.currentPaise", from: 9900, to: 14900 },
      { path: "startsAt", from: at("15:30"), to: at("16:30") },
      { path: "labels", from: ["Few Players Left"], to: ["Full"] },
      { path: "confirmed", from: null, to: true },
    ],
    changed: ["booking", "price.currentPaise", "startsAt", "labels", "confirmed"],
  });
  const v = snapshotView(s);
  assert.deepEqual(
    [v.state, v.booking, v.label, v.priceCurrentPaise, v.capacityTotal, v.booked, v.capacityLeft],
    ["scheduled", "full", "Full", 14900, 12, 12, 0],
  );
  assert.deepEqual(v.changes, [
    "booking: open → full",
    "price.currentPaise: ₹99 → ₹149",
    `startsAt: ${istDateTime(at("15:30"))} → ${istDateTime(at("16:30"))}`,
    "labels: Few Players Left → Full",
    "confirmed: — → true",
  ]);
  assert.equal(
    changesCell(s),
    "booking=open→full | price.currentPaise=9900→14900 | startsAt=2026-12-07T15:30:00.000Z→2026-12-07T16:30:00.000Z"
      + " | labels=Few Players Left→Full | confirmed=→true",
  );
  // A page's first read of a game it was listed with: what the page added is the news.
  assert.deepEqual(
    snapshotView(snap({ schemaVersion: 2, prevObservedAt: null, diff: [{ path: "capacity.total", to: 12 }] })).changes,
    ["capacity.total: — → 12"],
  );
});

test("a v1 snapshot: booking from seats, else availability, else the label", () => {
  const listing = snapshotView(snap({ via: "listing", state: { status: "few_left", statusLabel: "Few Players Left" }, changed: ["status"] }));
  assert.deepEqual([listing.state, listing.booking, listing.labelKind, listing.label], ["scheduled", "open", "few_left", "Few Players Left"]);
  assert.deepEqual(listing.changes, ["status"]);
  const page = snapshotView(snap({ state: { capacityTotal: 12, capacityLeft: 0, booked: 12, availability: "InStock" } }));
  assert.deepEqual([page.booking, page.capacityTotal, page.booked], ["full", 12, 12]);
  assert.equal(snapshotView(snap({ state: { availability: "SoldOut" } })).booking, "full");
  assert.equal(snapshotView(snap({ state: { eventStatus: "EventCancelled" } })).state, "cancelled");
  assert.deepEqual(snapshotView(snap({ state: { status: "open" }, changed: [] })).changes, []);
  assert.equal(changesCell(snap({ changed: ["status", "booked"] })), "status booked");
});

test("describeChange says nothing for nothing", () => {
  assert.equal(describeChange({ path: "capacity.left", from: undefined, to: 3 }), "capacity.left: — → 3");
  assert.equal(describeChange({ path: "labels", from: [], to: ["Open"] }), "labels: none → Open");
});

/** A Humans of Football game as the scraper stores it (game 6372, read after kickoff). */
function hofGame(over: Partial<GameDoc> = {}): GameDoc {
  return {
    _id: id(7),
    schemaVersion: 2,
    source: "hof",
    externalId: "6372",
    url: "https://playwithhof.com/play/games/6372",
    title: "7v7 pickup football at Conscient Sports | Vasant Kunj",
    format: "7v7",
    city: "Delhi",
    metro: "delhi-ncr",
    localDate: "2026-12-11",
    localStart: "20:00",
    weekday: "Fri",
    startsAt: new Date("2026-12-11T14:30:00Z"),
    venue: { key: "hof:conscient-sports-vasant-kunj", externalId: "conscient-sports-vasant-kunj", name: "Conscient Sports | Vasant Kunj" },
    price: { currentPaise: 33000, listPaise: 45000 },
    capacity: { total: 14, left: 0, booked: 14 },
    lifecycle: "started",
    firstSeenAt: new Date("2026-12-10T19:56:00Z"),
    state: "scheduled",
    booking: "closed",
    labels: ["Full · join waitlist"],
    tracked: { booking: "closed" },
    sourceData: { urgency: "full", gameType: "HOF Select", pageChips: [] },
    milestones: { listed: { at: new Date("2026-12-10T19:56:00Z") }, full: { at: new Date("2026-12-11T12:53:00Z"), after: new Date("2026-12-11T04:23:00Z") } },
    outcome: { finalState: "scheduled", finalBooked: 14, finalCapacity: 14, finalLeft: 0, via: "final_read" },
    ...over,
  };
}

test("a Humans of Football game reads through the same view as any other site's", () => {
  const v = gameView(hofGame());
  assert.equal(v.v2, true);
  assert.equal(v.state, "scheduled");
  assert.equal(v.booking, "closed");
  assert.equal(v.labelKind, "full"); // their chip, keyed like every site's label
  assert.equal(v.label, "Full · join waitlist");
  assert.equal(v.venueKey, "hof:conscient-sports-vasant-kunj");
  assert.equal(v.parties, undefined); // Sports Social's alone: the game page leaves the cell out
  assert.equal(v.listedFrom, undefined);
  assert.deepEqual(v.outcome, { state: "scheduled", booked: 14, capacity: 14, left: 0, via: "final_read" });
  assert.deepEqual(v.milestones.map((m) => m.name), ["listed", "full"]);
});

test("what only one site records is shown as it is, minus what has a cell of its own", () => {
  assert.deepEqual(siteFields(hofGame()), [{ name: "game type", value: "HOF Select" }]); // empty pageChips left out
  assert.deepEqual(siteFields(hofGame({ sourceData: { urgency: "open", pageChips: ["Postponed", "Rain"] } })), [
    { name: "page chips", value: "Postponed, Rain" },
  ]);
  const sportsSocial = {
    sourceData: {
      urgency: "few_left", confirmText: "4/12 Confirm", confirmA: 4, confirmB: 12, gameOnBadge: false,
      participants: 11, parties: 9, validFrom: new Date("2026-12-07T01:00:00Z"), internalId: 81234,
    },
  };
  assert.deepEqual(siteFields(sportsSocial), [{ name: "internal id", value: "81234" }]);
  assert.deepEqual(siteFields({}), []);
  assert.deepEqual(siteFields({ sourceData: { newFlag: true, note: "  ", seenAt: new Date("2026-12-07T01:00:00Z") } }), [
    { name: "new flag", value: "yes" },
    { name: "seen at", value: istDateTime(new Date("2026-12-07T01:00:00Z")) },
  ]);
});

test("each site has a name, and a site added later shows its key until named", () => {
  assert.equal(sourceName("sportssocial"), "Sports Social");
  assert.equal(sourceName("hof"), "Humans of Football");
  assert.equal(sourceName("playo"), "playo");
});
