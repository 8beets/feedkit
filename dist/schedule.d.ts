export declare const MIN_INTERVAL_MIN = 30;
export declare const MAX_INTERVAL_MIN: number;
/** Interval multiplier after an unchanged response. */
export declare const UNCHANGED_GROWTH = 1.25;
/** The interval a feed gets when it is queued, assuming the fetch finds nothing new. */
export declare function grownInterval(current: number): number;
/** Median gap in minutes between the newest (up to 10) dated items, or null when there are too few dates. */
export declare function medianGapMinutes(publishedAt: (number | null)[]): number | null;
/** Seconds from a Cache-Control max-age (or s-maxage), if any. */
export declare function maxAgeSeconds(cacheControl: string | null): number | null;
/** Retry-After as seconds from now: either delta-seconds or an HTTP date. */
export declare function retryAfterSeconds(value: string | null, now?: number): number | null;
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
export declare function nextInterval(i: ScheduleInput): number;
/** Delay in minutes after a failed fetch: exponential backoff, at least any Retry-After, at most 24 hours. */
export declare function backoffMinutes(errorCount: number, baseMinutes: number, retryAfterSec: number | null): number;
