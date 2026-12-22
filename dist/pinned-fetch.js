import { lookup as systemLookup } from "node:dns";
import { Agent, fetch as undiciFetch } from "undici";
import { isPublicAddress } from "./address.js";
import { FeedFetchError } from "./fetch-error.js";
/**
 * A fetch that checks the resolved addresses inside the connection's own DNS lookup. There is no second
 * lookup, so the address that was checked is the one connected to. URLs that contain an IP address never
 * reach the lookup and must be checked before. undici's own fetch is used because an Agent only works
 * reliably with the fetch from the same release.
 */
export function pinnedFetch(lookup = systemLookup, allowed = isPublicAddress) {
    const checkedLookup = (hostname, options, callback) => lookup(hostname, options, (error, address, family) => {
        if (error)
            return callback(error, address, family);
        const found = typeof address === "string" ? [{ address }] : address;
        if (found.every((entry) => allowed(entry.address)))
            return callback(null, address, family);
        callback(new FeedFetchError("PRIVATE_ADDRESS"), "", 0);
    });
    const dispatcher = new Agent({ connect: { lookup: checkedLookup } });
    const pinned = async (url, init) => {
        try {
            return await undiciFetch(url, { ...init, dispatcher });
        }
        catch (error) {
            // undici wraps connection errors in a TypeError.
            const cause = error.cause;
            throw cause instanceof FeedFetchError ? cause : error;
        }
    };
    return pinned;
}
