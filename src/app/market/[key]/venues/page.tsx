import Link from "next/link";
import { FILTER_SELECT, SEARCH_INPUT, TOPBAR_BTN } from "@/components/admin/dashboard/shared/styles";
import { FilterForm } from "@/components/market/client";
import { GroupTable } from "@/components/market/GroupTable";
import { ExportLink, PageHead } from "@/components/market/ui";
import { count } from "@/lib/market/format";
import { VENUE_SORTS, parseGroupQuery, withParams, type SearchParams } from "@/lib/market/params";
import { filterOptions, venueRows } from "@/lib/market/queries";

export default async function MarketVenues({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { key } = await params;
  const sp = await searchParams;
  const base = `/market/${key}`;
  const q = parseGroupQuery(sp, VENUE_SORTS, "upcoming");
  const [rows, options] = await Promise.all([venueRows(q), filterOptions(q.site)]);

  return (
    <>
      <PageHead
        title="Venues"
        sub={`${count(rows.length)} venues. Fill and price are over every game tracked at the venue.`}
        actions={<ExportLink href={`${base}/export/venues${withParams(sp, {})}`}>Venues CSV</ExportLink>}
      />
      <FilterForm key={JSON.stringify(sp)} keep={["sort", "dir"]}>
        <input name="q" defaultValue={q.q} placeholder="Venue name — Enter" className={SEARCH_INPUT} />
        <select name="city" defaultValue={q.city ?? ""} className={FILTER_SELECT}>
          <option value="">All cities</option>
          {options.cities.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <Link href={`${base}/venues${withParams({}, { site: q.site })}`} className={TOPBAR_BTN}>Reset</Link>
      </FilterForm>
      <GroupTable by="venue" rows={rows} sp={sp} sort={q.sort} dir={q.dir} base={base} site={q.site} />
    </>
  );
}
