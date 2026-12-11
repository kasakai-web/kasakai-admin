import Link from "next/link";
import {
  BADGE, BADGE_AMBER, BADGE_BLUE, BADGE_GRAY, BADGE_GREEN, BADGE_RED, BADGE_VIOLET,
  SECTION_SUB, SECTION_TITLE, STAT_CARD, STAT_LABEL, TOPBAR_BTN,
} from "@/components/admin/dashboard/shared/styles";
import { PAGE_SIZE, withParams, type SearchParams } from "@/lib/market/params";
import { count } from "@/lib/market/format";

/* Building blocks for the market viewer, in the admin dashboard's own Tailwind atoms
   so the page looks like the rest of the portal. Server components, except where a
   file says "use client". */

export function PageHead({ title, sub, actions }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-[18px] flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className={SECTION_TITLE}>{title}</h1>
        {sub && <p className={SECTION_SUB}>{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Kpi({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "ok" | "warn" | "bad" }) {
  const color = tone === "bad" ? "text-danger" : tone === "warn" ? "text-warning" : tone === "ok" ? "text-success" : "text-fg";
  return (
    <div className={STAT_CARD}>
      <div className={STAT_LABEL}>{label}</div>
      <div className={`mb-[6px] font-mono text-[28px] font-medium ${color}`}>{value}</div>
      {sub && <div className="font-mono text-[12px] text-muted">{sub}</div>}
    </div>
  );
}

const STATUS_BADGES: Record<string, string> = {
  open: BADGE_GREEN,
  filling_fast: BADGE_BLUE,
  few_left: BADGE_AMBER,
  full: BADGE_VIOLET,
  cancelled: BADGE_RED,
  unknown: BADGE_GRAY,
  ok: BADGE_GREEN,
  partial: BADGE_BLUE,
  skipped: BADGE_GRAY,
  degraded: BADGE_AMBER,
  aborted: BADGE_RED,
  failed: BADGE_RED,
  running: BADGE_BLUE,
  upcoming: BADGE_GREEN,
  started: BADGE_BLUE,
  ended: BADGE_GRAY,
  removed: BADGE_RED,
  scheduled: BADGE_GREEN,
  postponed: BADGE_AMBER,
  closed: BADGE_GRAY,
  gone: BADGE_RED,
};

export function Badge({ value, label }: { value?: string | null; label?: string }) {
  if (!value) return <span className="text-muted">—</span>;
  return <span className={`${BADGE} ${STATUS_BADGES[value] ?? BADGE_GRAY}`}>{label ?? value.replace(/_/g, " ")}</span>;
}

/** A column header that sorts by `sortKey`; clicking the active one flips direction. */
export function SortHeader({
  label, sortKey, sp, current, dir, title,
}: { label: string; sortKey: string; sp: SearchParams; current: string; dir: 1 | -1; title?: string }) {
  const active = current === sortKey;
  const next = active ? (dir === 1 ? "desc" : "asc") : undefined;
  return (
    <th title={title}>
      <Link
        href={withParams(sp, { sort: sortKey, dir: next, page: undefined })}
        className={`inline-flex items-center gap-1 hover:text-accent ${active ? "text-accent" : ""}`}
        scroll={false}
      >
        {label}
        <span aria-hidden className="text-[9px]">{active ? (dir === 1 ? "▲" : "▼") : "↕"}</span>
      </Link>
    </th>
  );
}

export function Pager({ sp, page, total }: { sp: SearchParams; page: number; total: number }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);
  const link = (p: number, text: string, disabled: boolean) =>
    disabled ? (
      <span className={`${TOPBAR_BTN} pointer-events-none opacity-40`}>{text}</span>
    ) : (
      <Link className={TOPBAR_BTN} href={withParams(sp, { page: p === 1 ? undefined : p })} scroll={false}>{text}</Link>
    );
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 font-mono text-[12px] text-muted">
      <span>
        {count(from)}–{count(to)} of {count(total)}
      </span>
      <div className="flex items-center gap-2">
        {link(1, "« First", page <= 1)}
        {link(page - 1, "‹ Prev", page <= 1)}
        <span className="px-2">Page {page} / {pages}</span>
        {link(page + 1, "Next ›", page >= pages)}
        {link(pages, "Last »", page >= pages)}
      </div>
    </div>
  );
}

/** A download link for a CSV export of what the page shows. A plain <a>: the browser
    streams the file, nothing is buffered in the page. */
export function ExportLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} download className={`${TOPBAR_BTN} border-accent! text-accent!`}>
      ⤓ {children}
    </a>
  );
}

/** Links out to the competitor's site never carry the referrer: the viewer's URL
    contains its access key. */
export function Outbound({ href, children }: { href?: string | null; children: React.ReactNode }) {
  if (!href) return <>{children}</>;
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className="text-info hover:underline">
      {children}
    </a>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="px-6 py-12 text-center text-[14px] text-muted">{children}</div>;
}

/** A thin horizontal bar for a 0–1 ratio, with the number beside it. */
export function FillBar({ ratio }: { ratio?: number | null }) {
  if (typeof ratio !== "number") return <span className="text-muted" title="Seat count not read yet">—</span>;
  const pct = Math.round(ratio * 100);
  const color = pct >= 90 ? "bg-violet" : pct >= 50 ? "bg-success" : pct > 0 ? "bg-warning" : "bg-muted-2";
  return (
    <span className="inline-flex items-center gap-2 font-mono text-[12px]">
      <span className="inline-block h-[6px] w-[54px] overflow-hidden rounded-full bg-surface-2">
        <span className={`block h-full ${color}`} style={{ width: `${Math.max(pct, 2)}%` }} />
      </span>
      {pct}%
    </span>
  );
}
