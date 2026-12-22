import ipaddr from "ipaddr.js";
import { FeedFetchError } from "./fetch-error.js";
/** Azure's metadata and DNS service. It is only reachable inside Azure, but its address is in a public range. */
const AZURE_PLATFORM = "168.63.129.16";
const GLOBAL_IPV6 = ipaddr.IPv6.parseCIDR("2000::/3");
/** Addresses that IPv6-only networks (DNS64) make up to reach an IPv4 host. */
const NAT64 = ipaddr.IPv6.parseCIDR("64:ff9b::/96");
/** Whether an IP address is on the public internet: not private, loopback, link-local or otherwise reserved. */
export function isPublicAddress(address) {
    if (!ipaddr.isValid(address))
        return false;
    let ip = ipaddr.process(address); // Unwraps IPv4-mapped IPv6 addresses.
    if (ip instanceof ipaddr.IPv6) {
        if (ip.match(NAT64))
            ip = new ipaddr.IPv4(ip.toByteArray().slice(12));
        else if (!ip.match(GLOBAL_IPV6))
            return false;
    }
    return ip.range() === "unicast" && ip.toString() !== AZURE_PLATFORM;
}
const LOCAL_NAME = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|home\.arpa)$/;
/** Parse a URL that is about to be fetched, or throw when it must not be. Does not resolve the hostname. */
export function checkUrl(input, allowPrivateAddresses) {
    if (!URL.canParse(input))
        throw new FeedFetchError("INVALID_URL");
    const url = new URL(input);
    if (url.protocol !== "http:" && url.protocol !== "https:")
        throw new FeedFetchError("UNSUPPORTED_SCHEME");
    if (url.username || url.password)
        throw new FeedFetchError("URL_HAS_CREDENTIALS");
    if (!allowPrivateAddresses && !isPublicHost(url.hostname))
        throw new FeedFetchError("PRIVATE_ADDRESS");
    return url;
}
/** `hostname` comes from a URL, which has already turned forms such as 0x7f.1 into 127.0.0.1. */
function isPublicHost(hostname) {
    if (hostname.startsWith("["))
        return isPublicAddress(hostname.slice(1, -1));
    if (ipaddr.IPv4.isValid(hostname))
        return isPublicAddress(hostname);
    const name = hostname.replace(/\.$/, "");
    return name.includes(".") && !LOCAL_NAME.test(name);
}
