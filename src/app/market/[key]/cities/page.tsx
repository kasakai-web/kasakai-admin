import { FILTER_SELECT, TABLE, TABLE_WRAP } from "@/components/admin/dashboard/shared/styles";
import { FilterForm } from "@/components/market/client";
import { GroupTable } from "@/components/market/GroupTable";
import { ExportLink, PageHead } from "@/components/market/ui";
import { CITY_SORTS, parseGroupQuery, withParams, type SearchParams } from "@/lib/market/params";
import { cityRows, filterOptions, kickoffGrid } from "@/lib/market/queries";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function MarketCities({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { key } = await params;
  const sp = await searchParams;
  const base = `/market/${key}`;
  const q = parseGroupQuery(sp, CITY_SORTS, "upcoming");
  const [rows, grid, options] = await Promise.all([
    cityRows({ ...q, city: undefined }),
    kickoffGrid({ site: q.site, city: q.city }),
    filterOptions(q.site),
  ]);

  const hours = [...new Set(grid.map((g) => g.hour))].sort();
  const cell = new Map(grid.map((g) => [`${g.weekday} ${g.hour}`, g.games]));
  const peak = Math.max(1, ...grid.map((g) => g.games));

  return (
    <>
      <PageHead
        title="Cities"
        sub="Every city with games tracked."
        actions={<ExportLink href={`${base}/export/cities${withParams(sp, { city: undefined })}`}>Cities CSV</ExportLink>}
      />
      <div className="mb-8">
        <GroupTable by="city" rows={rows} sp={sp} sort={q.sort} dir={q.dir} base={base} site={q.site} />
      </div>

      <PageHead
        title="When games are offered"
        sub="Games tracked per weekday and IST kick-off hour. Darker is more."
      />
      <FilterForm key={JSON.stringify(sp)} keep={["sort", "dir"]}>
        <select name="city" defaultValue={q.city ?? ""} className={FILTER_SELECT}>
          <option value="">All cities</option>
          {options.cities.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </FilterForm>
      <div className={TABLE_WRAP}>
        <table className={`${TABLE} min-w-0!`}>
          <thead>
            <tr>
              <th>Day</th>
              {hours.map((h) => <th key={h} className="text-center!">{h}:00</th>)}
            </tr>
          </thead>
          <tbody>
            {WEEKDAYS.map((day) => (
              <tr key={day}>
                <td className="font-mono font-semibold text-fg">{day}</td>
                {hours.map((h) => {
                  const n = cell.get(`${day} ${h}`) ?? 0;
                  return (
                    <td
                      key={h}
                      className="text-center! font-mono text-[12px]"
                      style={{ background: n ? `rgba(91, 230, 178, ${0.08 + (n / peak) * 0.6})` : undefined }}
                    >
                      {n || ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
