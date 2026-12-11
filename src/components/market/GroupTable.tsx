import Link from "next/link";
import { TABLE, TABLE_WRAP } from "@/components/admin/dashboard/shared/styles";
import { Empty, FillBar, Outbound, SortHeader } from "@/components/market/ui";
import { count, istDateTime, rupees } from "@/lib/market/format";
import type { Dir, SearchParams } from "@/lib/market/params";
import type { GroupRow } from "@/lib/market/queries";

/* The venue and city roll-ups share one table: the same measures, a different key. */

export function GroupTable({
  by, rows, sp, sort, dir, base,
}: { by: "venue" | "city"; rows: GroupRow[]; sp: SearchParams; sort: string; dir: Dir; base: string }) {
  const header = (label: string, key: string, title?: string) => (
    <SortHeader label={label} sortKey={key} sp={sp} current={sort} dir={dir} title={title} />
  );
  const gamesLink = (r: GroupRow, extra = "") =>
    by === "venue"
      ? `${base}/games?venue=${encodeURIComponent(String(r._id))}${extra}`
      : `${base}/games?city=${encodeURIComponent(String(r._id))}${extra}`;

  return (
    <div className={TABLE_WRAP}>
      <table className={`${TABLE} min-w-[1200px]!`}>
        <thead>
          <tr>
            {by === "venue" ? header("Venue", "name") : header("City", "city")}
            {by === "venue" ? header("City", "city") : header("Venues", "venues")}
            {header("Upcoming", "upcoming")}
            {header("Tracked", "games")}
            {header("Avg fill", "fill", "Over games whose seat count has been read")}
            {header("Median price", "price")}
            {header("Full", "soldOut", "Games marked full when last seen")}
            {header("Cancelled", "cancelled")}
            <th>Next game</th>
            {by === "venue" && header("Last seen", "lastSeen")}
            {by === "venue" && <th>Links</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={String(r._id)}>
              <td className="max-w-[320px] font-semibold text-fg">
                {by === "venue" ? (
                  <span title={r.address}>{r.name ?? r._id ?? "Unknown venue"}</span>
                ) : (
                  String(r._id)
                )}
              </td>
              <td>
                {by === "venue" ? r.city : <Link className="text-info hover:underline" href={`${base}/venues?city=${encodeURIComponent(String(r._id))}`}>{count(r.venues)}</Link>}
              </td>
              <td><Link className="text-info hover:underline" href={gamesLink(r, "&lifecycle=upcoming")}>{count(r.upcoming)}</Link></td>
              <td><Link className="text-info hover:underline" href={gamesLink(r)}>{count(r.games)}</Link></td>
              <td><FillBar ratio={r.avgFill} /> <span className="font-mono text-[11px] text-muted">n={r.read}</span></td>
              <td className="font-mono">{rupees(r.medianPrice)}</td>
              <td>{count(r.soldOut)}</td>
              <td className={r.cancelled ? "text-warning" : ""}>{count(r.cancelled)}</td>
              <td className="font-mono text-[13px] whitespace-nowrap">{istDateTime(r.nextGame)}</td>
              {by === "venue" && <td className="font-mono text-[12px] whitespace-nowrap text-muted">{istDateTime(r.lastSeen)}</td>}
              {by === "venue" && (
                <td className="whitespace-nowrap">
                  <Outbound href={r.url}>site ↗</Outbound>{" "}
                  {r.mapsUrl && <Outbound href={r.mapsUrl}>map ↗</Outbound>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <Empty>Nothing matches.</Empty>}
    </div>
  );
}
