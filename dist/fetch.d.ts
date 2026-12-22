import { type ReadOptions } from "./read.js";
export { isPublicAddress } from "./address.js";
export { FeedFetchError, type FetchCode } from "./fetch-error.js";
export { readFeed, type FeedText, type ReadOptions } from "./read.js";
export interface FetchFeedOptions extends ReadOptions {
    /** Request headers, such as User-Agent, If-None-Match and If-Modified-Since. */
    headers?: HeadersInit;
    signal?: AbortSignal;
    /** Time for the whole fetch, redirects and body included. Default 15 seconds. */
    timeoutMs?: number;
    /** Default 5. */
    maxRedirects?: number;
    /** Skip every private address check. For tests and feeds on your own network. */
    allowPrivateAddresses?: boolean;
    /**
     * Resolves a hostname to all its IP addresses, which are checked before each request. The connection
     * resolves the name again, so an attacker who controls the DNS server can still change the answer.
     */
    resolve?: (hostname: string, signal: AbortSignal) => Promise<string[]>;
    /** Replaces the runtime's fetch, and on Node.js the address check made when connecting. */
    fetch?: typeof globalThis.fetch;
}
export interface FetchedFeed {
    /** 2xx, or 304 when the feed has not changed. */
    status: number;
    headers: Headers;
    /** The URL that answered, after redirects. Pass it to `parseFeed`. */
    url: string;
    /** The URL to save instead of the requested one, when it has moved for good. */
    permanentUrl: string | null;
    /** The decoded body, or null for a 304. */
    text: string | null;
    /** Reading stopped at a limit, and `text` ends after the last complete item before it. */
    truncated: boolean;
}
/** Fetch a feed, checking the URL and each redirect, and read it with `readFeed`. */
export declare function fetchFeed(input: string, options?: FetchFeedOptions): Promise<FetchedFeed>;
