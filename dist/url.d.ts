export declare function resolveUrl(href: string | null | undefined, base: string): string | null;
/** Normalise an article URL for de-duplication: drop the fragment and tracking parameters. */
export declare function canonicalizeUrl(url: string | null): string | null;
