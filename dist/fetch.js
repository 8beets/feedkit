// Fetching feeds from untrusted URLs with web standard APIs. Node.js gets fetch-node.ts instead.
import { checkUrl, isPublicAddress } from "./address.js";
import { FeedFetchError } from "./fetch-error.js";
import { readFeed } from "./read.js";
export { isPublicAddress } from "./address.js";
export { FeedFetchError } from "./fetch-error.js";
export { readFeed } from "./read.js";
const REDIRECTS = [301, 302, 303, 307, 308];
const ACCEPT = "application/rss+xml, application/atom+xml, application/feed+json, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.8";
/** Fetch a feed, checking the URL and each redirect, and read it with `readFeed`. */
export async function fetchFeed(input, options = {}) {
    const timeout = AbortSignal.timeout(options.timeoutMs ?? 15_000);
    const signal = options.signal
        ? AbortSignal.any([options.signal, timeout])
        : timeout;
    const { response, ...found } = await follow(input, options, signal);
    const { status, headers } = response;
    // A 304 never has a body to cancel.
    if (status === 304)
        return { status, headers, ...found, text: null, truncated: false };
    if (!response.ok)
        return refuse("HTTP_STATUS", response);
    return { status, headers, ...found, ...(await readFeed(response, options)) };
}
async function refuse(code, response) {
    await response.body?.cancel();
    throw new FeedFetchError(code, response);
}
async function checkAddresses({ hostname }, { allowPrivateAddresses, resolve }, signal) {
    // checkUrl has already judged IP addresses.
    if (allowPrivateAddresses || !resolve || /^\[|^[\d.]+$/.test(hostname))
        return;
    const addresses = await resolve(hostname, signal);
    if (!addresses.length)
        throw new FeedFetchError("HOST_NOT_FOUND");
    if (!addresses.every(isPublicAddress))
        throw new FeedFetchError("PRIVATE_ADDRESS");
}
/** Follow redirects by hand, so that each target is checked before it is requested. */
async function follow(input, options, signal) {
    // A plain variable, because some runtimes refuse to call fetch as a method of another object.
    const { fetch = globalThis.fetch, maxRedirects = 5 } = options;
    const headers = new Headers(options.headers);
    if (!headers.has("accept"))
        headers.set("accept", ACCEPT);
    let url = checkUrl(input, !!options.allowPrivateAddresses);
    let permanentUrl = null;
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
        const next = checkUrl(new URL(location, url).href, !!options.allowPrivateAddresses);
        if (next.origin !== url.origin) {
            headers.delete("authorization");
            headers.delete("cookie");
        }
        permanent &&= response.status === 301 || response.status === 308;
        if (permanent)
            permanentUrl = next.href;
        url = next;
    }
    throw new FeedFetchError("TOO_MANY_REDIRECTS");
}
