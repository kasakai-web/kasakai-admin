import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GAME_SORTS, gameFilter, groupFilter, parseGameQuery, VENUE_SORTS, parseGroupQuery, parseRunQuery, runFilter, siteOf,
  withParams,
} from "./params.ts";

test("an empty query is everything, soonest first, page 1", () => {
  const q = parseGameQuery({});
  assert.deepEqual(gameFilter(q), {});
  assert.equal(q.sort, "kickoff");
  assert.equal(q.dir, 1);
  assert.equal(q.page, 1);
});

test("valid values become filter VALUES", () => {
  const q = parseGameQuery({
    city: "Pune", from: "2026-12-08", to: "2026-12-14", status: "full", lifecycle: "upcoming",
    venue: "sportssocial:294", format: "6v6", min: "100", max: "200", read: "1", q: "turf",
  });
  assert.deepEqual(gameFilter(q), {
    $and: [
      { city: "Pune" },
      { localDate: { $gte: "2026-12-08", $lte: "2026-12-14" } },
      { $or: [
        { schemaVersion: 2, "sourceData.urgency": "full" },
        { schemaVersion: { $ne: 2 }, status: "full" },
      ] },
      { lifecycle: "upcoming", state: { $ne: "removed" } },
      { $or: [{ "venue.key": "sportssocial:294" }, { source: "sportssocial", "venue.externalId": 294 }] },
      { format: "6v6" },
      { "price.currentPaise": { $gte: 10000, $lte: 20000 } },
      { "capacity.total": { $gt: 0 } },
      { $or: [
        { title: { $regex: "turf", $options: "i" } },
        { "venue.name": { $regex: "turf", $options: "i" } },
        { externalId: { $regex: "turf", $options: "i" } },
      ] },
    ],
  });
});

test("removed is a state in v2 and a lifecycle in v1", () => {
  assert.deepEqual(gameFilter(parseGameQuery({ lifecycle: "removed" })), {
    $and: [{ $or: [{ state: "removed" }, { lifecycle: "removed" }] }],
  });
});

test("a venue id that is not a number can only be a v2 key", () => {
  assert.deepEqual(gameFilter(parseGameQuery({ venue: "hof:turf-12" })), { $and: [{ "venue.key": "hof:turf-12" }] });
});

test("venue keys must look like one", () => {
  for (const venue of ["294", "{$gt:0}", "sportssocial:", ":294", "SportsSocial:294", "a:b:c", "x:$ne", "x: 1"]) {
    assert.equal(parseGameQuery({ venue }).venue, undefined, venue);
  }
});

test("page-read time sorts on the value computed from either layout", () => {
  assert.equal(GAME_SORTS.checked, "pageReadAt");
});

test("nothing from the URL can become an operator or a bad value", () => {
  const q = parseGameQuery({
    status: "$ne", lifecycle: "anything", venue: "{$gt:0}", format: "1v1;drop", from: "2026-13-01",
    to: "yesterday", min: "-5", max: "1e9", page: "0", sort: "__proto__", dir: "sideways",
    "city[$ne]": "x",
  });
  assert.deepEqual(gameFilter(q), {});
  assert.equal(q.sort, "kickoff");
  assert.equal(q.page, 1);
});

test("search text is matched literally, not as a pattern", () => {
  const filter = gameFilter(parseGameQuery({ q: "a.*(b" })) as { $and: [{ $or: [{ title: { $regex: string } }] }] };
  assert.equal(filter.$and[0].$or[0].title.$regex, "a\\.\\*\\(b");
});

test("a repeated parameter uses its first value, and values are length-capped", () => {
  const q = parseGameQuery({ city: ["Pune", "Mumbai"], q: "x".repeat(500) });
  assert.equal(q.city, "Pune");
  assert.equal(q.q?.length, 80);
});

test("non-kickoff sorts default to biggest first", () => {
  assert.equal(parseGameQuery({ sort: "fill" }).dir, -1);
  assert.equal(parseGameQuery({ sort: "fill", dir: "asc" }).dir, 1);
});

test("group queries whitelist their sorts", () => {
  assert.equal(parseGroupQuery({ sort: "games" }, VENUE_SORTS, "upcoming").sort, "games");
  assert.equal(parseGroupQuery({ sort: "$where" }, VENUE_SORTS, "upcoming").sort, "upcoming");
  assert.deepEqual(groupFilter({}), {});
});

test("links keep the current values and drop the changed or empty ones", () => {
  assert.equal(withParams({ city: "Pune", page: "3", q: "" }, { page: undefined, sort: "fill" }), "?city=Pune&sort=fill");
  assert.equal(withParams({}, {}), "");
});

test("a site narrows every query to that site's games, before any other filter", () => {
  assert.deepEqual(gameFilter(parseGameQuery({ site: "hof" })), { $and: [{ source: "hof" }] });
  assert.deepEqual(gameFilter(parseGameQuery({ site: "hof", city: "Delhi" })), {
    $and: [{ source: "hof" }, { city: "Delhi" }],
  });
  const group = parseGroupQuery({ site: "sportssocial", city: "Pune" }, VENUE_SORTS, "upcoming");
  assert.equal(group.site, "sportssocial");
  assert.deepEqual(groupFilter(group), { $and: [{ source: "sportssocial" }, { city: "Pune" }] });
});

test("no site is every site", () => {
  assert.equal(parseGameQuery({}).site, undefined);
  assert.deepEqual(groupFilter({ city: "Pune" }), { $and: [{ city: "Pune" }] });
  assert.deepEqual(runFilter({}), {});
});

test("any well-formed source key is a site, so a new one needs no code here", () => {
  for (const site of ["hof", "sportssocial", "playo", "site_2", "a".repeat(32)]) assert.equal(siteOf({ site }), site, site);
});

test("a site that is not a source key is ignored, not matched", () => {
  for (const site of ["HOF", "Sports Social", "1hof", "_hof", "hof:", "hof-x", "$ne", "{$gt:0}", "a".repeat(33), "a".repeat(80)]) {
    assert.equal(siteOf({ site }), undefined, site);
  }
  assert.deepEqual(gameFilter(parseGameQuery({ "site[$ne]": "hof", site: ["$where", "hof"] })), {});
});

test("runs: one site's or all, a page at a time", () => {
  const q = parseRunQuery({ site: "hof", page: "3" });
  assert.deepEqual(q, { site: "hof", page: 3 });
  assert.deepEqual(runFilter(q), { source: "hof" });
  assert.equal(parseRunQuery({ page: "0" }).page, 1);
  assert.equal(parseRunQuery({ page: "x" }).page, 1);
});

test("links to other pages keep the site and drop what is empty", () => {
  assert.equal(withParams({}, { site: "hof", city: "Delhi", lifecycle: "upcoming" }), "?site=hof&city=Delhi&lifecycle=upcoming");
  assert.equal(withParams({}, { site: undefined, venue: "hof:depot-18" }), "?venue=hof%3Adepot-18");
});
