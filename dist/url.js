export function resolveUrl(href, base) {
    if (typeof href !== "string" || !href.trim())
        return null;
    try {
        const u = new URL(href.trim(), base);
        if (u.protocol !== "http:" && u.protocol !== "https:")
            return null;
        return u.toString();
    }
    catch {
        return null;
    }
}
// Campaign and click identifiers that ad networks, social sites and mailing tools add to links.
const TRACKING_PARAM = /^(utm_\w+|fbclid|gclid|dclid|gbraid|wbraid|msclkid|yclid|igshid|mc_cid|mc_eid|_hsenc|_hsmi|ref_src)$/i;
/** Normalise an article URL for de-duplication: drop the fragment and tracking parameters. */
export function canonicalizeUrl(url) {
    if (!url)
        return null;
    try {
        const u = new URL(url);
        u.hash = "";
        // Copy the keys first: deleting while iterating the live iterator would skip entries.
        // oxlint-disable-next-line unicorn/no-useless-spread
        for (const key of [...u.searchParams.keys()]) {
            if (TRACKING_PARAM.test(key))
                u.searchParams.delete(key);
        }
        u.hostname = u.hostname.toLowerCase();
        return u.toString();
    }
    catch {
        return null;
    }
}
