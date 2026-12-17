import type { Metadata } from "next";
import { assertKey } from "@/lib/market/access";
import { marketDbConfigured } from "@/lib/market/db";
import { sourceName } from "@/lib/market/format";
import { listSites } from "@/lib/market/queries";
import { MarketTabs, type SiteChoice } from "@/components/market/client";

/* Market data: the football games competitor sites list, collected by kasakai-scraper
   (one source per site, all in one database). Deliberately OUTSIDE /dashboard: there
   is no login here. The key in the URL is the permission (lib/market/access.ts), and
   nothing links to this page. */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Market data",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  // The URL carries the access key: never send it to a site we link to.
  referrer: "no-referrer",
};

/** The sites to switch between, by name. A database that cannot be read gives none: the
    page below then reports the error itself, which a failing layout could not. */
async function siteChoices(): Promise<SiteChoice[]> {
  if (!marketDbConfigured()) return [];
  try {
    const keys = await listSites();
    return keys.map((key) => ({ key, name: sourceName(key) })).sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export default async function MarketLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  assertKey(key);
  const base = `/market/${key}`;
  const sites = await siteChoices();

  return (
    <div className="mx-auto w-full max-w-[1440px] px-6 py-7 max-[640px]:px-3">
      <header className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">KasaKai · market data</div>
          <h1 className="mt-1 text-[22px] font-semibold text-fg">Football games on competitor sites</h1>
        </div>
        <p className="max-w-[640px] text-[12.5px] leading-relaxed text-muted">
          {/* Typographic apostrophes, not &apos;: SWC drops the leading space of a
              wrapped JSX text run that contains an entity (see CLAUDE.md). */}
          <b className="text-body">Fill</b> is seats booked ÷ seats total; “—” means the game’s page hasn’t been
          read yet, not zero. <b className="text-body">Their label</b> (“Few Players Left”, “Filling fast · 3
          left” …) is the site’s own wording, shown as it is: fill is read from the seat counts, never from
          it. Sports Social’s “7/12 Confirm” hint is shown as-is and unverified.
        </p>
      </header>
      <MarketTabs base={base} sites={sites} />
      {marketDbConfigured() ? (
        children
      ) : (
        <div className="border border-[rgba(245,158,11,0.25)] bg-surface px-5 py-4 text-[14px] text-warning">
          The scraper database is not configured on this server: set <code>MARKET_MONGO_URI</code> (a read-only
          user on <code>kasakai_scraper</code>).
        </div>
      )}
    </div>
  );
}
