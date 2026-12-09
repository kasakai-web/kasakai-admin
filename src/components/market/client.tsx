"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

/* The market viewer's only client code: the tab highlight and filters that apply
   as soon as a dropdown changes. Everything else renders on the server. */

const TABS = [
  ["", "Overview"],
  ["/games", "Games"],
  ["/venues", "Venues"],
  ["/cities", "Cities"],
  ["/runs", "Scraper runs"],
] as const;

export function MarketTabs({ base }: { base: string }) {
  const pathname = usePathname();
  return (
    <nav className="mb-6 flex flex-wrap gap-1 border-b border-border">
      {TABS.map(([suffix, label]) => {
        const href = `${base}${suffix}`;
        const active = suffix === "" ? pathname === base : pathname.startsWith(href);
        return (
          <Link
            key={label}
            href={href}
            className={`-mb-px border-b-2 px-4 py-[10px] font-mono text-[12px] uppercase tracking-[0.12em] transition-colors ${
              active ? "border-accent text-fg" : "border-transparent text-muted hover:text-body"
            }`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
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
        // Sort order survives a filter change; the page number does not.
        const current = new URLSearchParams(window.location.search);
        for (const name of keep) {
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
