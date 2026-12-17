import { TABLE, TABLE_WRAP } from "@/components/admin/dashboard/shared/styles";
import { Badge, Empty, ExportLink, PageHead, Pager } from "@/components/market/ui";
import { count, istDateTime, minutes, sourceName } from "@/lib/market/format";
import { parseRunQuery, withParams, type SearchParams } from "@/lib/market/params";
import { listRuns } from "@/lib/market/queries";

/* Scraper health: one row per run. If the data looks wrong, look here first. Every site
   is run separately, so a run is always one site's. */

export default async function MarketRuns({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { key } = await params;
  const sp = await searchParams;
  const q = parseRunQuery(sp);
  const { total, rows } = await listRuns(q);

  return (
    <>
      <PageHead
        title="Scraper runs"
        sub="About one run an hour for each site. A healthy run is “ok” with every request answered 200."
        actions={<ExportLink href={`/market/${key}/export/runs${withParams({}, { site: q.site })}`}>Runs CSV</ExportLink>}
      />
      <div className={TABLE_WRAP}>
        <table className={`${TABLE} min-w-[1200px]!`}>
          <thead>
            <tr>
              <th>Started (IST)</th>{!q.site && <th>Site</th>}<th>Status</th><th>Took</th><th>Requests</th><th>Responses</th>
              <th title="Listing parts read in full: a city on Sports Social, the whole list on Humans of Football">Listings</th>
              <th>Cards</th><th>New</th><th>Changed</th><th>Pages read</th><th>Issues</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const codes = Object.entries(r.stats?.fetch?.byStatus ?? {});
              const bad = codes.some(([code]) => code !== "200");
              return (
                <tr key={String(r._id)}>
                  <td className="font-mono text-[13px] whitespace-nowrap">{istDateTime(r.startedAt)}</td>
                  {!q.site && <td className="whitespace-nowrap">{sourceName(r.source)}</td>}
                  <td><Badge value={r.status} /></td>
                  <td className="font-mono text-[13px]">{minutes(r.durationSeconds)}</td>
                  <td className="font-mono text-[13px]">{count(r.stats?.fetch?.requests)}</td>
                  <td className={`font-mono text-[12px] ${bad ? "text-warning" : "text-muted"}`}>
                    {codes.map(([code, n]) => `${code}×${n}`).join(" ") || "—"}
                  </td>
                  <td className="font-mono text-[13px]">
                    {r.stats?.listing ? `${count(r.stats.listing.partitionsComplete)}/${count(r.stats.listing.partitions)}` : "—"}
                  </td>
                  <td className="font-mono text-[13px]">{count(r.stats?.listing?.cards)}</td>
                  <td className="font-mono text-[13px]">{count(r.stats?.listing?.new)}</td>
                  <td className="font-mono text-[13px]">{count(r.stats?.listing?.changed)}</td>
                  <td className="font-mono text-[13px]">
                    {count(r.stats?.detail?.fetched)}
                    {r.stats?.detail?.failed ? <span className="text-warning"> ({r.stats.detail.failed} failed)</span> : null}
                  </td>
                  <td className="max-w-[360px] text-[12.5px]">
                    {(r.issues ?? []).length === 0 && !r.message ? (
                      <span className="text-muted">none</span>
                    ) : (
                      <ul className="flex flex-col gap-1">
                        {r.message && <li className="text-muted">{r.message}</li>}
                        {(r.issues ?? []).map((i) => (
                          <li key={i.key} className={i.level === "error" ? "text-danger" : "text-warning"}>{i.message}</li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <Empty>No runs recorded yet.</Empty>}
      </div>
      <Pager sp={sp} page={q.page} total={total} />
    </>
  );
}
