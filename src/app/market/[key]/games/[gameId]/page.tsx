import Link from "next/link";
import { notFound } from "next/navigation";
import { GAME_INFO_CELL, GAME_INFO_GRID, TABLE, TABLE_WRAP, TOPBAR_BTN } from "@/components/admin/dashboard/shared/styles";
import { Badge, Empty, ExportLink, FillBar, Outbound, PageHead } from "@/components/market/ui";
import { count, istDateTime, pct, rupees } from "@/lib/market/format";
import { gameSnapshots, getGame } from "@/lib/market/queries";

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={GAME_INFO_CELL}>
      <div className="mb-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted">{label}</div>
      <div className="text-fg">{children}</div>
    </div>
  );
}

export default async function MarketGame({ params }: { params: Promise<{ key: string; gameId: string }> }) {
  const { key, gameId } = await params;
  const base = `/market/${key}`;
  const game = await getGame(gameId);
  if (!game) notFound();
  const history = await gameSnapshots(game._id);
  const seatReads = history.filter((s) => typeof s.state.capacityTotal === "number" && s.state.capacityTotal > 0);
  const kickoff = new Date(game.startsAt).getTime();

  return (
    <>
      <div className="mb-4">
        <Link href={`${base}/games`} className="font-mono text-[12px] text-muted hover:text-fg">← All games</Link>
      </div>
      <PageHead
        title={game.venue?.name ?? game.title}
        sub={
          <>
            {game.title} · {game.city} · <Outbound href={game.url}>open on Sports Social ↗</Outbound>
          </>
        }
        actions={<ExportLink href={`${base}/export/snapshots?game=${String(game._id)}`}>History CSV</ExportLink>}
      />

      <div className={GAME_INFO_GRID}>
        <Cell label="Kickoff (IST)">{game.weekday} {game.localDate} · {game.localStart} ({count(game.durationMins)} min)</Cell>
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
        <Cell label="Booking parties">{count(game.participants?.parties)} <span className="text-muted">(people booking together count once)</span></Cell>
        <Cell label="Their label"><Badge value={game.status} label={game.statusLabel ?? undefined} /></Cell>
        <Cell label="Lifecycle"><Badge value={game.lifecycle} /></Cell>
        <Cell label="Outcome">
          {game.outcome ? (
            <>
              <Badge value={game.outcome.finalStatus} />{" "}
              {typeof game.outcome.finalBooked === "number" && `${game.outcome.finalBooked}/${game.outcome.finalTotal ?? "?"} played`}
            </>
          ) : "—"}
        </Cell>
        <Cell label="Listed on their site">{istDateTime(game.schemaOrg?.validFrom)}</Cell>
        <Cell label="First seen by us">{istDateTime(game.firstSeenAt)}</Cell>
        <Cell label="Game page last read">{istDateTime(game.lastDetailAt)}</Cell>
        <Cell label="Address">
          {game.venue?.address ?? "—"} {game.venue?.mapsUrl && <Outbound href={game.venue.mapsUrl}>map ↗</Outbound>}
        </Cell>
        <Cell label="“Confirm” hint (unverified)">{game.hints?.confirmText ?? "—"}</Cell>
        <Cell label="Data quality">
          {[...(game.quality?.listingFlags ?? []), ...(game.quality?.detailFlags ?? [])].join(", ") || "no flags"}
        </Cell>
      </div>

      {seatReads.length > 0 && (
        <>
          <PageHead title="Fill over time" sub="One bar per reading of the game page; hours before kickoff underneath." />
          <div className="mb-6 flex h-[150px] items-end gap-[6px] overflow-x-auto border border-border bg-surface px-4 pt-4 pb-2">
            {seatReads.map((s) => {
              const ratio = (s.state.booked ?? 0) / (s.state.capacityTotal ?? 1);
              const hours = Math.round((kickoff - new Date(s.observedAt).getTime()) / 3_600_000);
              return (
                <div key={String(s._id)} className="flex h-full min-w-[38px] flex-col items-center justify-end gap-1" title={`${istDateTime(s.observedAt)}: ${s.state.booked}/${s.state.capacityTotal}`}>
                  <span className="font-mono text-[11px] text-body">{pct(ratio)}</span>
                  <div className="w-full rounded-t-[2px] bg-accent/70" style={{ height: `${Math.max(ratio * 80, 2)}%` }} />
                  <span className="font-mono text-[10px] text-muted">{hours >= 0 ? `-${hours}h` : `+${-hours}h`}</span>
                </div>
              );
            })}
          </div>
        </>
      )}

      <PageHead title="Change history" sub={`${history.length} observations, each written only when something changed.`} />
      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <thead>
            <tr>
              <th>Seen (IST)</th><th title="Last observation before this one">Previous</th><th>From</th><th>What changed</th>
              <th>Their label</th><th>Price</th><th>Booked</th><th>Site status</th>
            </tr>
          </thead>
          <tbody>
            {history.map((s) => (
              <tr key={String(s._id)}>
                <td className="font-mono text-[13px] whitespace-nowrap">{istDateTime(s.observedAt)}</td>
                <td className="font-mono text-[12px] whitespace-nowrap text-muted">{istDateTime(s.prevObservedAt)}</td>
                <td><Badge value={s.via === "detail" ? "running" : "upcoming"} label={s.via === "detail" ? "game page" : "listing"} /></td>
                <td className="text-[13px] text-muted">{(s.changed ?? []).join(", ") || "first sighting"}</td>
                <td>{s.state.status ? <Badge value={s.state.status} label={s.state.statusLabel ?? undefined} /> : "—"}</td>
                <td className="font-mono text-[13px]">{rupees(s.state.priceCurrentPaise)}</td>
                <td className="font-mono text-[13px]">
                  {typeof s.state.capacityTotal === "number" ? `${count(s.state.booked)}/${count(s.state.capacityTotal)}` : "—"}
                </td>
                <td className="text-[13px] text-muted">{[s.state.eventStatus, s.state.availability].filter(Boolean).join(" · ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {history.length === 0 && <Empty>No history recorded for this game.</Empty>}
      </div>
      <div className="mt-4">
        <Link href={`${base}/games?venue=${game.venue?.externalId ?? ""}`} className={TOPBAR_BTN}>Other games at this venue</Link>
      </div>
    </>
  );
}
