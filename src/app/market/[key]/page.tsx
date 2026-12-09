import Link from "next/link";
import { STATS_GRID, TABLE, TABLE_WRAP } from "@/components/admin/dashboard/shared/styles";
import { Badge, ExportLink, FillBar, Kpi, PageHead } from "@/components/market/ui";
import { ago, count, istDateTime, istDay, minutes, pct, rupees } from "@/lib/market/format";
import { cityRows, overview } from "@/lib/market/queries";

/* Overview: is the data fresh, how big is the market, and where. */

const STALE_WARN_H = 2;
const STALE_BAD_H = 6;

export default async function MarketOverview({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const base = `/market/${key}`;
  const now = new Date();
  const [o, cities] = await Promise.all([overview(now), cityRows({ sort: "upcoming", dir: -1 })]);

  const finished = o.lastFinished?.finishedAt;
  const hoursOld = finished ? (now.getTime() - new Date(finished).getTime()) / 3_600_000 : Infinity;
  const freshness = hoursOld > STALE_BAD_H ? "bad" : hoursOld > STALE_WARN_H ? "warn" : "ok";
  const circuitOpen = o.circuit?.state === "open";
  const maxAdded = Math.max(1, ...o.addedPerDay.map((d) => d.games));

  return (
    <>
      <div className={STATS_GRID.replace("mb-6", "mb-px")}>
        <Kpi
          label="Data updated"
          value={ago(finished, now)}
          tone={circuitOpen ? "bad" : freshness}
          sub={
            circuitOpen
              ? `paused: site refused us · until ${istDateTime(o.circuit?.until)}`
              : `next run ${o.nextRunAt ? istDateTime(o.nextRunAt) : "—"}`
          }
        />
        <Kpi
          label="Last run"
          value={<Badge value={o.lastRun?.status} />}
          sub={
            o.lastRun
              ? `${istDateTime(o.lastRun.startedAt)} · ${count(o.lastRun.stats?.fetch?.requests)} requests · ${minutes(o.lastRun.durationSeconds)}`
              : "no runs yet"
          }
        />
        <Kpi label="Upcoming games" value={count(o.upcoming)} sub={`${count(o.games)} tracked in total`} />
        <Kpi label="Cities · venues" value={`${count(o.citiesLive)} · ${count(o.venues)}`} sub="cities with upcoming games · venues seen" />
      </div>
      <div className={STATS_GRID}>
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
          sub="first day counts everything already listed"
        />
      </div>

      <PageHead
        title="Cities"
        sub="Ranked by upcoming games. Open a city's games or venues from its row."
        actions={<ExportLink href={`${base}/export/cities`}>Cities CSV</ExportLink>}
      />
      <div className={`${TABLE_WRAP} mb-8`}>
        <table className={TABLE}>
          <thead>
            <tr>
              <th>City</th><th>Upcoming</th><th>Tracked</th><th>Venues</th><th>Avg fill</th>
              <th>Median price</th><th>Full</th><th>Cancelled</th><th>Next game</th>
            </tr>
          </thead>
          <tbody>
            {cities.map((c) => (
              <tr key={String(c._id)}>
                <td className="font-semibold text-fg">{c._id}</td>
                <td><Link className="text-info hover:underline" href={`${base}/games?city=${encodeURIComponent(String(c._id))}&lifecycle=upcoming`}>{count(c.upcoming)}</Link></td>
                <td>{count(c.games)}</td>
                <td><Link className="text-info hover:underline" href={`${base}/venues?city=${encodeURIComponent(String(c._id))}`}>{count(c.venues)}</Link></td>
                <td><FillBar ratio={c.avgFill} /></td>
                <td className="font-mono">{rupees(c.medianPrice)}</td>
                <td>{count(c.soldOut)}</td>
                <td className={c.cancelled ? "text-warning" : ""}>{count(c.cancelled)}</td>
                <td className="font-mono text-[13px]">{istDateTime(c.nextGame)}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
