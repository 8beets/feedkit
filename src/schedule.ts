// Adaptive polling: how long to wait before fetching a feed again.

export const MIN_INTERVAL_MIN = 30;
export const MAX_INTERVAL_MIN = 12 * 60;
const MAX_BACKOFF_MIN = 24 * 60;
/** Interval multiplier after an unchanged response. */
export const UNCHANGED_GROWTH = 1.25;

/** The interval a feed gets when it is queued, assuming the fetch finds nothing new. */
export function grownInterval(current: number): number {
  return Math.round(
    clamp(current * UNCHANGED_GROWTH, MIN_INTERVAL_MIN, MAX_INTERVAL_MIN),
  );
}

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));

/** Median gap in minutes between the newest (up to 10) dated items, or null when there are too few dates. */
export function medianGapMinutes(
  publishedAt: (number | null)[],
): number | null {
  const dates = publishedAt
    .filter((d): d is number => d != null)
    .sort((a, b) => b - a)
    .slice(0, 10);
  if (dates.length < 3) return null;
  const gaps = dates
    .slice(1)
    .map((d, i) => (dates[i] - d) / 60_000)
    .sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)];
}

/** Seconds from a Cache-Control max-age (or s-maxage), if any. */
export function maxAgeSeconds(cacheControl: string | null): number | null {
  const m = cacheControl?.match(/(?:^|,)\s*(?:s-maxage|max-age)\s*=\s*(\d+)/i);
  return m ? Number(m[1]) : null;
}

/** Retry-After as seconds from now: either delta-seconds or an HTTP date. */
export function retryAfterSeconds(
  value: string | null,
  now = Date.now(),
): number | null {
  if (!value) return null;
  if (/^\d+$/.test(value.trim())) return Number(value.trim());
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : Math.max(0, Math.round((t - now) / 1000));
}

export interface ScheduleInput {
  /** The feed's current interval in minutes. */
  current: number;
  /** "changed": a 200 with content; "unchanged": a 304 or an identical body (the interval already grew when queued). */
  outcome: "changed" | "unchanged";
  newItems: number;
  /** Publication dates of the items in the feed document (only for "changed"). */
  publishedAt?: (number | null)[];
  cacheControl?: string | null;
}

/**
 * Next polling interval in minutes, between 30 minutes and 12 hours:
 * - from the feed's posting rate (a quarter of the median gap between recent posts), when it has dates;
 * - otherwise halved when new items appeared, or kept when nothing changed (queueing already grew it 25%);
 * - never sooner than the server's Cache-Control max-age (still capped at 12 hours).
 */
export function nextInterval(i: ScheduleInput): number {
  let minutes: number;
  const gap =
    i.outcome === "changed" ? medianGapMinutes(i.publishedAt ?? []) : null;
  if (gap != null) minutes = gap / 4;
  else if (i.newItems > 0) minutes = i.current / 2;
  else minutes = i.current;
  const maxAge = maxAgeSeconds(i.cacheControl ?? null);
  if (maxAge != null) minutes = Math.max(minutes, maxAge / 60);
  return Math.round(clamp(minutes, MIN_INTERVAL_MIN, MAX_INTERVAL_MIN));
}

/** Delay in minutes after a failed fetch: exponential backoff, at least any Retry-After, at most 24 hours. */
export function backoffMinutes(
  errorCount: number,
  baseMinutes: number,
  retryAfterSec: number | null,
): number {
  const exp = baseMinutes * 2 ** Math.min(errorCount, 10);
  return Math.round(
    clamp(
      Math.max(exp, (retryAfterSec ?? 0) / 60),
      MIN_INTERVAL_MIN,
      MAX_BACKOFF_MIN,
    ),
  );
}
