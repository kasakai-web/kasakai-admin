import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { notFound } from "next/navigation";

/* The market viewer has no login: knowing the link IS the permission. The link is
   /market/<MARKET_VIEW_KEY>. A wrong key, or no key configured, is the ordinary 404,
   so the page cannot be discovered by trying URLs. Rotating the variable kills every
   old link at once. */

const MIN_KEY_LENGTH = 24;

export function keyIsValid(key: string | undefined): boolean {
  const expected = process.env.MARKET_VIEW_KEY;
  if (!expected || expected.length < MIN_KEY_LENGTH || !key) return false;
  // Compare digests, not strings: constant time, and equal lengths by construction.
  const a = createHash("sha256").update(key).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** For pages and layouts: 404 unless the key is right. */
export function assertKey(key: string | undefined): void {
  if (!keyIsValid(key)) notFound();
}
