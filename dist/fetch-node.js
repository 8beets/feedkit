// The Node.js build of the fetch entry point: the same API, with addresses checked while connecting.
import { fetchFeed as fetchFeedAnywhere, } from "./fetch.js";
import { pinnedFetch } from "./pinned-fetch.js";
export * from "./fetch.js";
let publicFetch;
export function fetchFeed(input, options = {}) {
    const fetch = options.fetch ??
        (options.allowPrivateAddresses
            ? globalThis.fetch
            : (publicFetch ??= pinnedFetch()));
    return fetchFeedAnywhere(input, { ...options, fetch });
}
