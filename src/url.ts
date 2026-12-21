export function resolveUrl(
  href: string | null | undefined,
  base: string,
): string | null {
  if (typeof href !== "string" || !href.trim()) return null;
  try {
    const u = new URL(href.trim(), base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** Normalise an article URL for de-duplication: drop the fragment and tracking parameters. */
export function canonicalizeUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    u.hash = "";
    // Copy the keys first: deleting while iterating the live iterator would skip entries.
    // oxlint-disable-next-line unicorn/no-useless-spread
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_\w+|fbclid|gclid|mc_cid|mc_eid|ref_src)$/i.test(key))
        u.searchParams.delete(key);
    }
    u.hostname = u.hostname.toLowerCase();
    return u.toString();
  } catch {
    return null;
  }
}
