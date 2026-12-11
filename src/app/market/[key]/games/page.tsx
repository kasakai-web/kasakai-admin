import Link from "next/link";
import { FILTER_SELECT, SEARCH_INPUT, TABLE, TABLE_WRAP, TOPBAR_BTN } from "@/components/admin/dashboard/shared/styles";
import { FilterForm } from "@/components/market/client";
import { Badge, Empty, ExportLink, FillBar, Outbound, PageHead, Pager, SortHeader } from "@/components/market/ui";
import { count, istDateTime, rupees, sourceName } from "@/lib/market/format";
import { LIFECYCLES, STATUSES, one, parseGameQuery, withParams, type SearchParams } from "@/lib/market/params";
import { filterOptions, listGames } from "@/lib/market/queries";
import { gameView } from "@/lib/market/shape";

const LABEL = "flex flex-col gap-1 font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted";

export default async function MarketGames({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { key } = await params;
  const sp = await searchParams;
  const base = `/market/${key}`;
  const q = parseGameQuery(sp);
  const [{ total, rows }, options] = await Promise.all([listGames(q), filterOptions(q.site)]);
  const exportQs = withParams(sp, { page: undefined });
  const siteQs = withParams({}, { site: q.site }); // what a link to another page keeps
  const venues = q.city ? options.venues.filter((v) => v.city === q.city) : options.venues;
  // The labels this site's games carry (and the chosen one, so the dropdown shows it).
  const labels = STATUSES.filter((s) => options.labels.includes(s) || s === q.status);
  const sort = (label: string, sortKey: string, title?: string) => (
    <SortHeader label={label} sortKey={sortKey} sp={sp} current={q.sort} dir={q.dir} title={title} />
  );

  return (
    <>
      <PageHead
        title="Games"
        sub={`${count(total)} games match. Click a game for its full history.`}
        actions={
          <>
            <ExportLink href={`${base}/export/games${exportQs}`}>Games CSV</ExportLink>
            <ExportLink href={`${base}/export/snapshots${exportQs}`}>Change history CSV</ExportLink>
          </>
        }
      />

      <FilterForm key={JSON.stringify(sp)} keep={["sort", "dir"]}>
        <label className={`${LABEL} min-w-[220px] flex-1`}>
          Search
          <input name="q" defaultValue={q.q} placeholder="Title, venue or game id — Enter" className={SEARCH_INPUT} />
        </label>
        <label className={LABEL}>
          City
          <select name="city" defaultValue={q.city ?? ""} className={FILTER_SELECT}>
            <option value="">All cities</option>
            {options.cities.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className={LABEL}>
          Venue
          <select name="venue" defaultValue={q.venue ?? ""} className={`${FILTER_SELECT} max-w-[240px]`}>
            <option value="">All venues</option>
            {venues.map((v) => <option key={v.id} value={v.id}>{q.city ? v.name : `${v.city} · ${v.name}`}</option>)}
          </select>
        </label>
        <label className={LABEL}>
          From (IST)
          <input type="date" name="from" defaultValue={q.from} className={FILTER_SELECT} />
        </label>
        <label className={LABEL}>
          To
          <input type="date" name="to" defaultValue={q.to} className={FILTER_SELECT} />
        </label>
        <label className={LABEL}>
          Their label
          <select name="status" defaultValue={q.status ?? ""} className={FILTER_SELECT}>
            <option value="">Any</option>
            {labels.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
          </select>
        </label>
        <label className={LABEL}>
          When
          <select name="lifecycle" defaultValue={q.lifecycle ?? ""} className={FILTER_SELECT}>
            <option value="">Any</option>
            {LIFECYCLES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className={LABEL}>
          Format
          <select name="format" defaultValue={q.format ?? ""} className={FILTER_SELECT}>
            <option value="">Any</option>
            {options.formats.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </label>
        <label className={LABEL}>
          ₹ min
          <input name="min" inputMode="numeric" defaultValue={one(sp, "min")} className={`${FILTER_SELECT} w-[84px]`} />
        </label>
        <label className={LABEL}>
          ₹ max
          <input name="max" inputMode="numeric" defaultValue={one(sp, "max")} className={`${FILTER_SELECT} w-[84px]`} />
        </label>
        <label className="flex items-center gap-2 self-center pt-4 text-[13px] text-body">
          <input type="checkbox" name="read" value="1" defaultChecked={q.read} /> With seat count only
        </label>
        <button type="submit" className={TOPBAR_BTN}>Apply</button>
        <Link href={`${base}/games${siteQs}`} className={TOPBAR_BTN}>Reset</Link>
      </FilterForm>

      <div className={TABLE_WRAP}>
        <table className={`${TABLE} min-w-[1500px]!`}>
          <thead>
            <tr>
              {sort("Kickoff (IST)", "kickoff")}
              {sort("City", "city")}
              {sort("Venue", "venue")}
              <th>Format</th>
              {sort("Price", "price", "Current price; list price struck through")}
              {sort("Booked", "booked", "Seats booked / seats total, from the game page")}
              {sort("Fill", "fill")}
              {sort("Left", "left")}
              <th title="Can a seat be booked now: seat counts first, then the site's own signals. Closed from kickoff.">Booking</th>
              <th title="The site's own label, verbatim">Their label</th>
              <th title="Cancelled, removed or postponed, else upcoming / started / ended">When</th>
              {sort("First seen", "firstSeen")}
              {sort("Page read", "checked", "When the game page was last read")}
              <th title="The site listing the game; opens its page there">Site</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => {
              const v = gameView(g);
              return (
              <tr key={String(g._id)}>
                <td className="whitespace-nowrap">
                  <Link href={`${base}/games/${String(g._id)}${siteQs}`} className="font-mono text-[13px] text-fg hover:text-accent">
                    {g.weekday} {g.localDate.slice(8)}/{g.localDate.slice(5, 7)} · {g.localStart}
                  </Link>
                </td>
                <td>{g.city}</td>
                <td className="max-w-[280px]">
                  <Link href={`${base}/games/${String(g._id)}${siteQs}`} className="line-clamp-2 hover:text-accent" title={g.title}>
                    {g.venue?.name ?? g.title}
                  </Link>
                </td>
                <td className="font-mono text-[13px]">{g.format ?? "—"}</td>
                <td className="font-mono text-[13px] whitespace-nowrap">
                  {rupees(g.price?.currentPaise)}
                  {g.price?.listPaise && g.price.listPaise !== g.price.currentPaise ? (
                    <span className="ml-1 text-muted line-through">{rupees(g.price.listPaise)}</span>
                  ) : null}
                </td>
                <td className="font-mono text-[13px]">
                  {g.capacity?.total ? `${count(g.capacity.booked)}/${count(g.capacity.total)}` : <span className="text-muted">—</span>}
                </td>
                <td><FillBar ratio={g.fill} /></td>
                <td className="font-mono text-[13px]">{count(g.capacity?.left)}</td>
                <td><Badge value={v.booking} /></td>
                <td><Badge value={v.labelKind ?? (v.label ? "unknown" : undefined)} label={v.label} /></td>
                <td><Badge value={v.when} /></td>
                <td className="font-mono text-[12px] whitespace-nowrap text-muted">{istDateTime(g.firstSeenAt)}</td>
                <td className="font-mono text-[12px] whitespace-nowrap text-muted">{istDateTime(v.pageReadAt)}</td>
                <td className="whitespace-nowrap"><Outbound href={g.url}>{sourceName(g.source)} ↗</Outbound></td>
              </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <Empty>No games match these filters.</Empty>}
      </div>
      <Pager sp={sp} page={q.page} total={total} />
    </>
  );
}
