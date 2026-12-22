// Fetching feeds from untrusted URLs with web standard APIs. Node.js gets fetch-node.ts instead.
import { checkUrl, isPublicAddress } from "./address.js";
import { FeedFetchError } from "./fetch-error.js";
import { readFeed, type ReadOptions } from "./read.js";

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

const REDIRECTS = [301, 302, 303, 307, 308];
const ACCEPT =
  "application/rss+xml, application/atom+xml, application/feed+json, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.8";

/** Fetch a feed, checking the URL and each redirect, and read it with `readFeed`. */
export async function fetchFeed(
  input: string,
  options: FetchFeedOptions = {},
): Promise<FetchedFeed> {
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 15_000);
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeout])
    : timeout;
  const { response, ...found } = await follow(input, options, signal);
  const { status, headers } = response;
  // A 304 never has a body to cancel.
  if (status === 304)
    return { status, headers, ...found, text: null, truncated: false };
  if (!response.ok) return refuse("HTTP_STATUS", response);
  return { status, headers, ...found, ...(await readFeed(response, options)) };
}

async function refuse(
  code: "HTTP_STATUS" | "INVALID_REDIRECT" | "OPAQUE_REDIRECT",
  response: Response,
): Promise<never> {
  await response.body?.cancel();
  throw new FeedFetchError(code, response);
}

async function checkAddresses(
  { hostname }: URL,
  { allowPrivateAddresses, resolve }: FetchFeedOptions,
  signal: AbortSignal,
) {
  // checkUrl has already judged IP addresses.
  if (allowPrivateAddresses || !resolve || /^\[|^[\d.]+$/.test(hostname))
    return;
  const addresses = await resolve(hostname, signal);
  if (!addresses.length) throw new FeedFetchError("HOST_NOT_FOUND");
  if (!addresses.every(isPublicAddress))
    throw new FeedFetchError("PRIVATE_ADDRESS");
}

/** Follow redirects by hand, so that each target is checked before it is requested. */
async function follow(
  input: string,
  options: FetchFeedOptions,
  signal: AbortSignal,
) {
  // A plain variable, because some runtimes refuse to call fetch as a method of another object.
  const { fetch = globalThis.fetch, maxRedirects = 5 } = options;
  const headers = new Headers(options.headers);
  if (!headers.has("accept")) headers.set("accept", ACCEPT);
  let url = checkUrl(input, !!options.allowPrivateAddresses);
  let permanentUrl: string | null = null;
  let permanent = true;
  for (let hops = 0; hops <= maxRedirects; hops++) {
    await checkAddresses(url, options, signal);
    const response = await fetch(url.href, {
      headers,
      redirect: "manual",
      signal,
    });
    if (response.type === "opaqueredirect")
      return refuse("OPAQUE_REDIRECT", response);
    if (!REDIRECTS.includes(response.status))
      return { response, url: url.href, permanentUrl };

    const location = response.headers.get("location");
    if (!location || !URL.canParse(location, url.href))
      return refuse("INVALID_REDIRECT", response);
    await response.body?.cancel();
    const next = checkUrl(
      new URL(location, url).href,
      !!options.allowPrivateAddresses,
    );
    if (next.origin !== url.origin) {
      headers.delete("authorization");
      headers.delete("cookie");
    }
    permanent &&= response.status === 301 || response.status === 308;
    if (permanent) permanentUrl = next.href;
    url = next;
  }
  throw new FeedFetchError("TOO_MANY_REDIRECTS");
}
