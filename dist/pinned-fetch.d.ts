import type { LookupFunction } from "node:net";
/**
 * A fetch that checks the resolved addresses inside the connection's own DNS lookup. There is no second
 * lookup, so the address that was checked is the one connected to. URLs that contain an IP address never
 * reach the lookup and must be checked before. undici's own fetch is used because an Agent only works
 * reliably with the fetch from the same release.
 */
export declare function pinnedFetch(lookup?: LookupFunction, allowed?: (address: string) => boolean): typeof globalThis.fetch;
