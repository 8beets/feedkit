/** Whether an IP address is on the public internet: not private, loopback, link-local or otherwise reserved. */
export declare function isPublicAddress(address: string): boolean;
/** Parse a URL that is about to be fetched, or throw when it must not be. Does not resolve the hostname. */
export declare function checkUrl(input: string, allowPrivateAddresses: boolean): URL;
