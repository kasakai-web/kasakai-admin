import Link from "next/link";
import { STATS_GRID, TABLE, TABLE_WRAP } from "@/components/admin/dashboard/shared/styles";
import { Badge, Empty, ExportLink, FillBar, Kpi, PageHead } from "@/components/market/ui";
import { ago, count, istDateTime, istDay, minutes, pct, rupees, sourceName } from "@/lib/market/format";
import { siteOf, withParams, type SearchParams } from "@/lib/market/params";
import { cityRows, overview, scraperStatus } from "@/lib/market/queries";

/* Overview: is each site's data fresh, how big is the market, and where. Everything
   below the scrapers is one site's numbers, or every site's together. */

const STALE_WARN_H = 2;
const STALE_BAD_H = 6;

export default async function MarketOverview({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { key } = await params;
  const site = siteOf(await searchParams);
  const base = `/market/${key}`;
  const now = new Date();
  const [o, cities, scrapers] = await Promise.all([
    overview(site, now),
    cityRows({ site, sort: "upcoming", dir: -1 }),
    scraperStatus(site),
  ]);
  const maxAdded = Math.max(1, ...o.addedPerDay.map((d) => d.games));

  return (
    <>
      <PageHead title="Scrapers" sub="Each site is read on its own schedule, and pauses on its own if that site refuses us." />
      <div className={`${TABLE_WRAP} mb-6`}>
        <table className={`${TABLE} min-w-0!`}>
          <thead>
            <tr>
              <th>Site</th><th title="When its last run finished">Data updated</th><th>Last run</th>
              <th>Requests</th><th>Took</th><th>Next run</th>
            </tr>
          </thead>
          <tbody>
            {scrapers.map((s) => {
              const finished = s.lastFinished?.finishedAt;
              const hoursOld = finished ? (now.getTime() - new Date(finished).getTime()) / 3_600_000 : Infinity;
              const paused = s.circuit?.state === "open";
              const tone = paused || hoursOld > STALE_BAD_H ? "text-danger" : hoursOld > STALE_WARN_H ? "text-warning" : "text-success";
              return (
                <tr key={s.source}>
                  <td className="font-semibold text-fg">
                    <Link className="hover:text-accent" href={`${base}/runs${withParams({}, { site: s.source })}`}>{sourceName(s.source)}</Link>
                  </td>
                  <td className={`font-mono text-[13px] ${tone}`}>{ago(finished, now)}</td>
                  <td className="whitespace-nowrap">
                    <Badge value={s.lastRun?.status} />{" "}
                    <span className="font-mono text-[12px] text-muted">{s.lastRun ? istDateTime(s.lastRun.startedAt) : "no runs yet"}</span>
                  </td>
                  <td className="font-mono text-[13px]">{count(s.lastRun?.stats?.fetch?.requests)}</td>
                  <td className="font-mono text-[13px]">{minutes(s.lastRun?.durationSeconds)}</td>
                  <td className="font-mono text-[13px]">
                    {paused ? (
                      <span className="text-danger" title={s.circuit?.reason}>paused: the site refused us · until {istDateTime(s.circuit?.until)}</span>
                    ) : (
                      istDateTime(s.nextRunAt)
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {scrapers.length === 0 && <Empty>No scraper has run yet.</Empty>}
      </div>

      <div className={STATS_GRID.replace("grid-cols-4", "grid-cols-3")}>
        <Kpi label="Upcoming games" value={count(o.upcoming)} sub={`${count(o.games)} tracked in total`} />
        <Kpi label="Cities · venues" value={`${count(o.citiesLive)} · ${count(o.venues)}`} sub="cities with upcoming games · venues seen" />
        <Kpi
          label="Avg fill, upcoming"
          value={pct(o.avgFillUpcoming)}
          sub={`over ${count(o.readUpcoming)} of ${count(o.upcoming)} games with a seat count`}
        />
        <Kpi label="Full right now" value={count(o.soldOutUpcoming)} sub="upcoming games marked full" />
        <Kpi label="Cancelled, 7 days" value={count(o.cancelled7d)} tone={o.cancelled7d ? "warn" : undefined} sub="seen cancelled in the last week" />
        <Kpi
          label="New listings, 14 days"
          value={count(o.addedPerDay.reduce((n, d) => n + d.games, 0))}
          sub="a site's first day counts everything it already listed"
        />
      </div>

      <PageHead
        title="Cities"
        sub="Ranked by upcoming games. Open a city's games or venues from its row."
        actions={<ExportLink href={`${base}/export/cities${withParams({}, { site })}`}>Cities CSV</ExportLink>}
      />
      <div className={`${TABLE_WRAP} mb-8`}>
        <table className={TABLE}>
          <thead>
            <tr>
              <th>City</th>{!site && <th>Sites</th>}<th>Upcoming</th><th>Tracked</th><th>Venues</th><th>Avg fill</th>
              <th>Median price</th><th>Full</th><th>Cancelled</th><th>Next game</th>
            </tr>
          </thead>
          <tbody>
            {cities.map((c) => (
              <tr key={String(c._id)}>
                <td className="font-semibold text-fg">{c._id}</td>
                {!site && <td className="text-[13px] text-muted">{(c.sources ?? []).map(sourceName).join(" · ")}</td>}
                <td><Link className="text-info hover:underline" href={`${base}/games${withParams({}, { site, city: c._id ?? undefined, lifecycle: "upcoming" })}`}>{count(c.upcoming)}</Link></td>
                <td>{count(c.games)}</td>
                <td><Link className="text-info hover:underline" href={`${base}/venues${withParams({}, { site, city: c._id ?? undefined })}`}>{count(c.venues)}</Link></td>
                <td><FillBar ratio={c.avgFill} /></td>
                <td className="font-mono">{rupees(c.medianPrice)}</td>
                <td>{count(c.soldOut)}</td>
                <td className={c.cancelled ? "text-warning" : ""}>{count(c.cancelled)}</td>
                <td className="font-mono text-[13px]">{istDateTime(c.nextGame)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {cities.length === 0 && <Empty>No games tracked yet.</Empty>}
      </div>

      <PageHead title="New listings per day" sub="Games seen for the first time, by IST day." />
      <div className="flex h-[140px] items-end gap-[6px] border border-border bg-surface px-4 pt-4 pb-2">
        {o.addedPerDay.length === 0 && <span className="m-auto text-[13px] text-muted">Nothing new in 14 days.</span>}
        {o.addedPerDay.map((d) => (
          <div key={d.day} className="flex h-full min-w-[34px] flex-1 flex-col items-center justify-end gap-1" title={`${d.day}: ${d.games}`}>
            <span className="font-mono text-[11px] text-body">{d.games}</span>
            <div className="w-full rounded-t-[2px] bg-accent/70" style={{ height: `${(d.games / maxAdded) * 80}%` }} />
            <span className="font-mono text-[10px] whitespace-nowrap text-muted">{istDay(`${d.day}T12:00:00+05:30`)}</span>
          </div>
        ))}
      </div>
    </>
  );
}
