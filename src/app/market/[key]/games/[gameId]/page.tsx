import Link from "next/link";
import { notFound } from "next/navigation";
import { GAME_INFO_CELL, GAME_INFO_GRID, TABLE, TABLE_WRAP, TOPBAR_BTN } from "@/components/admin/dashboard/shared/styles";
import { Badge, Empty, ExportLink, FillBar, Outbound, PageHead } from "@/components/market/ui";
import { count, istDateTime, pct, rupees, sourceName } from "@/lib/market/format";
import { siteOf, withParams, type SearchParams } from "@/lib/market/params";
import { gameSnapshots, getGame } from "@/lib/market/queries";
import { gameView, siteFields, snapshotView } from "@/lib/market/shape";

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={GAME_INFO_CELL}>
      <div className="mb-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted">{label}</div>
      <div className="text-fg">{children}</div>
    </div>
  );
}

const OUTCOME_VIA: Record<string, string> = {
  final_read: "read after the game",
  cancelled: "read when cancelled",
  page_gone: "its page was gone",
};

export default async function MarketGame({
  params,
  searchParams,
}: {
  params: Promise<{ key: string; gameId: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { key, gameId } = await params;
  // The site the list was showing, so "back" returns to it.
  const site = siteOf(await searchParams);
  const base = `/market/${key}`;
  const game = await getGame(gameId);
  if (!game) notFound();
  const v = gameView(game);
  const extras = siteFields(game);
  const gameOnBadge = game.sourceData?.gameOnBadge === true;
  const history = (await gameSnapshots(game._id)).map((s) => ({ s, view: snapshotView(s) }));
  // One bar per seat count: a snapshot written for some other change repeats the last one.
  const seatReads: typeof history = [];
  for (const entry of history) {
    const { capacityTotal, booked } = entry.view;
    if (typeof capacityTotal !== "number" || capacityTotal <= 0) continue;
    const last = seatReads.at(-1)?.view;
    if (last && last.capacityTotal === capacityTotal && last.booked === booked) continue;
    seatReads.push(entry);
  }
  const kickoff = new Date(game.startsAt).getTime();

  return (
    <>
      <div className="mb-4">
        <Link href={`${base}/games${withParams({}, { site })}`} className="font-mono text-[12px] text-muted hover:text-fg">
          ← {site ? `${sourceName(site)} games` : "All games"}
        </Link>
      </div>
      <PageHead
        title={game.venue?.name ?? game.title}
        sub={
          <>
            {game.title} · {game.city} · <Outbound href={game.url}>open on {sourceName(game.source)} ↗</Outbound>
          </>
        }
        actions={
          <ExportLink href={`${base}/export/snapshots${withParams({}, { game: String(game._id), site: game.source })}`}>History CSV</ExportLink>
        }
      />

      <div className={GAME_INFO_GRID}>
        <Cell label="Kickoff (IST)">
          {game.weekday} {game.localDate} · {game.localStart} ({count(game.durationMins)} min{game.endsAtAssumed ? ", assumed" : ""})
        </Cell>
        <Cell label="Format">{game.format ?? "—"}</Cell>
        <Cell label="Price">
          {rupees(game.price?.currentPaise)}
          {game.price?.listPaise && game.price.listPaise !== game.price.currentPaise && (
            <span className="ml-2 text-muted line-through">{rupees(game.price.listPaise)}</span>
          )}
        </Cell>
        <Cell label="Seats booked / total">
          {game.capacity?.total ? `${count(game.capacity.booked)} / ${count(game.capacity.total)} (${count(game.capacity.left)} left)` : "not read yet"}
        </Cell>
        <Cell label="Fill"><FillBar ratio={game.fill} /></Cell>
        {/* What only some sites show is left out where the game's site does not. */}
        {typeof v.parties === "number" && (
          <Cell label="Booking parties">{count(v.parties)} <span className="text-muted">(people booking together count once)</span></Cell>
        )}
        <Cell label="Status">
          <Badge value={v.state} /> <Badge value={v.booking} />
          {v.confirmed === true && <span className="ml-1 text-muted">confirmed by the organiser</span>}
        </Cell>
        <Cell label="Their label">
          <Badge value={v.labelKind ?? (v.label ? "unknown" : undefined)} label={v.label} />
        </Cell>
        <Cell label="Lifecycle"><Badge value={game.lifecycle} /></Cell>
        <Cell label="Outcome">
          {v.outcome ? (
            <>
              <Badge value={v.outcome.state} />{" "}
              {typeof v.outcome.booked === "number" && `${v.outcome.booked}/${v.outcome.capacity ?? "?"} booked`}
              {v.outcome.via && <span className="text-muted"> · {OUTCOME_VIA[v.outcome.via] ?? v.outcome.via}</span>}
            </>
          ) : "—"}
        </Cell>
        <Cell label="Milestones (IST)">
          {v.milestones.length ? (
            <ul className="space-y-[2px] text-[13px]">
              {v.milestones.map((m) => (
                <li key={m.name} title={m.after ? `between ${istDateTime(m.after)} and ${istDateTime(m.at)}` : undefined}>
                  <span className="text-muted">{m.name}</span> {istDateTime(m.at)}
                </li>
              ))}
            </ul>
          ) : "—"}
        </Cell>
        {v.listedFrom && <Cell label="Listed on their site">{istDateTime(v.listedFrom)}</Cell>}
        <Cell label="First seen by us">{istDateTime(game.firstSeenAt)}</Cell>
        <Cell label="Game page last read">{istDateTime(v.pageReadAt)}</Cell>
        <Cell label="Address">
          {game.venue?.address ?? "—"} {game.venue?.mapsUrl && <Outbound href={game.venue.mapsUrl}>map ↗</Outbound>}
        </Cell>
        {(v.confirmText || gameOnBadge) && (
          <Cell label="“Confirm” hint (unverified)">
            {v.confirmText ?? "—"}
            {gameOnBadge && <span className="text-muted"> · “Game On” badge</span>}
          </Cell>
        )}
        {extras.length > 0 && (
          <Cell label={`Only on ${sourceName(game.source)}`}>
            <ul className="space-y-[2px] text-[13px]">
              {extras.map((f) => (
                <li key={f.name}>
                  <span className="text-muted">{f.name}</span> {f.value}
                </li>
              ))}
            </ul>
          </Cell>
        )}
        <Cell label="Data quality">
          {[...(game.quality?.listingFlags ?? []), ...(game.quality?.detailFlags ?? [])].join(", ") || "no flags"}
        </Cell>
      </div>

      {seatReads.length > 0 && (
        <>
          <PageHead title="Fill over time" sub="One bar per change in the seat count; hours before kickoff underneath." />
          <div className="mb-6 flex h-[150px] items-end gap-[6px] overflow-x-auto border border-border bg-surface px-4 pt-4 pb-2">
            {seatReads.map(({ s, view }) => {
              const ratio = (view.booked ?? 0) / (view.capacityTotal ?? 1);
              const hours = Math.round((kickoff - new Date(s.observedAt).getTime()) / 3_600_000);
              return (
                <div key={String(s._id)} className="flex h-full min-w-[38px] flex-col items-center justify-end gap-1" title={`${istDateTime(s.observedAt)}: ${view.booked}/${view.capacityTotal}`}>
                  <span className="font-mono text-[11px] text-body">{pct(ratio)}</span>
                  <div className="w-full rounded-t-[2px] bg-accent/70" style={{ height: `${Math.max(ratio * 80, 2)}%` }} />
                  <span className="font-mono text-[10px] text-muted">{hours >= 0 ? `-${hours}h` : `+${-hours}h`}</span>
                </div>
              );
            })}
          </div>
        </>
      )}

      <PageHead
        title="Change history"
        sub={`${history.length} observations, each written only when something changed. “Previous” is the last read by the same channel: only it saw the old value.`}
      />
      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <thead>
            <tr>
              <th>Seen (IST)</th><th title="Last observation before this one">Previous</th><th>From</th><th>What changed</th>
              <th>State</th><th>Booking</th><th>Their label</th><th>Price</th><th>Booked</th>
            </tr>
          </thead>
          <tbody>
            {history.map(({ s, view }, index) => (
              <tr key={String(s._id)}>
                <td className="font-mono text-[13px] whitespace-nowrap">{istDateTime(s.observedAt)}</td>
                <td className="font-mono text-[12px] whitespace-nowrap text-muted">{istDateTime(s.prevObservedAt)}</td>
                <td><Badge value={s.via === "detail" ? "running" : "upcoming"} label={s.via === "detail" ? "game page" : "listing"} /></td>
                <td className="text-[13px] text-muted">
                  {index === 0 ? "first sighting" : view.changes.map((change) => <div key={change}>{change}</div>)}
                </td>
                <td><Badge value={view.state} /></td>
                <td><Badge value={view.booking} /></td>
                <td>{view.label || view.labelKind ? <Badge value={view.labelKind ?? "unknown"} label={view.label} /> : "—"}</td>
                <td className="font-mono text-[13px]">{rupees(view.priceCurrentPaise)}</td>
                <td className="font-mono text-[13px]">
                  {typeof view.capacityTotal === "number" ? `${count(view.booked)}/${count(view.capacityTotal)}` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {history.length === 0 && <Empty>No history recorded for this game.</Empty>}
      </div>
      {v.venueKey && (
        <div className="mt-4">
          <Link href={`${base}/games${withParams({}, { site, venue: v.venueKey })}`} className={TOPBAR_BTN}>Other games at this venue</Link>
        </div>
      )}
    </>
  );
}
