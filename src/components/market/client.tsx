"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { TOPBAR_BTN } from "@/components/admin/dashboard/shared/styles";
import { parseSite } from "@/lib/market/params";

/* The market viewer's only client code: the tabs and the site switch, and filters that
   apply as soon as a dropdown changes. Everything else renders on the server.

   The site being looked at is part of the URL (`?site=hof`), like every other filter,
   so each view stays a shareable link. A layout never sees the query string (it does
   not re-render on navigation), which is why the tabs read it here. */

const TABS = [
  ["", "Overview"],
  ["/games", "Games"],
  ["/venues", "Venues"],
  ["/cities", "Cities"],
  ["/runs", "Scraper runs"],
] as const;

export interface SiteChoice {
  key: string; // the scraper's source key
  name: string;
}

export function MarketTabs({ base, sites }: { base: string; sites: SiteChoice[] }) {
  const pathname = usePathname();
  const params = useSearchParams();
  // Read as the pages read it, so a site they ignore ("HOF") lights "All sites", as shown.
  const site = parseSite(params.get("site") ?? undefined) ?? "";
  // The tab this page belongs to (a game's own page belongs to Games).
  const tab = TABS.findLast(([suffix]) => suffix && pathname.startsWith(`${base}${suffix}`))?.[0] ?? "";
  const siteQs = site ? `?site=${encodeURIComponent(site)}` : "";

  // Switching site stays on the same tab and keeps the sort; the other filters (a
  // venue, a city) belong to the site being left, so they are dropped.
  const switchTo = (key: string) => {
    const query = new URLSearchParams();
    if (key) query.set("site", key);
    for (const name of ["sort", "dir"]) {
      const value = params.get(name);
      if (value) query.set(name, value);
    }
    const qs = query.toString();
    return `${base}${tab}${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
      {sites.length > 1 && (
        <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Site">
          <span className="mr-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted">Site</span>
          {[{ key: "", name: "All sites" }, ...sites].map((choice) => (
            <Link
              key={choice.key || "all"}
              href={switchTo(choice.key)}
              aria-current={choice.key === site ? "page" : undefined}
              className={`${TOPBAR_BTN} ${choice.key === site ? "border-accent! text-accent!" : ""}`}
            >
              {choice.name}
            </Link>
          ))}
        </div>
      )}
      <nav className="mb-6 flex flex-wrap gap-1 border-b border-border">
        {TABS.map(([suffix, label]) => (
          <Link
            key={label}
            href={`${base}${suffix}${siteQs}`}
            className={`-mb-px border-b-2 px-4 py-[10px] font-mono text-[12px] uppercase tracking-[0.12em] transition-colors ${
              suffix === tab ? "border-accent text-fg" : "border-transparent text-muted hover:text-body"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>
    </>
  );
}

/** Filters that apply as soon as a dropdown, date or checkbox changes; text fields
    apply on Enter. Submitting navigates client-side to the same page with the filled
    fields as the query string (empty ones left out, page reset to 1), so every view
    is a shareable URL. Without JavaScript it is an ordinary GET form. */
export function FilterForm({ children, keep = [] }: { children: React.ReactNode; keep?: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  return (
    <form
      method="get"
      className="mb-[18px] flex flex-wrap items-end gap-[10px]"
      onChange={(event) => {
        const target = event.target as unknown as HTMLInputElement | HTMLSelectElement;
        if (target.tagName === "SELECT" || target.type === "checkbox" || target.type === "date") {
          event.currentTarget.requestSubmit();
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        const query = new URLSearchParams();
        for (const [name, value] of new FormData(event.currentTarget)) {
          if (typeof value === "string" && value.trim()) query.set(name, value.trim());
        }
        // The site and the sort order survive a filter change; the page number does not.
        const current = new URLSearchParams(window.location.search);
        for (const name of ["site", ...keep]) {
          const value = current.get(name);
          if (value && !query.has(name)) query.set(name, value);
        }
        const qs = query.toString();
        router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
      }}
    >
      {children}
    </form>
  );
}
