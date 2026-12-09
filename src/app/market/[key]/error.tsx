"use client";

/* A database or query failure on any market page lands here, inside the layout, so
   the tabs stay usable. The message is generic on purpose: the error can carry the
   connection host. */

export default function MarketError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="border border-[rgba(239,68,68,0.25)] bg-surface px-5 py-4 text-[14px] text-danger">
      Couldn’t read the scraper database just now.{" "}
      <button type="button" onClick={reset} className="cursor-pointer underline">
        Try again
      </button>
    </div>
  );
}
