// Feed auto-discovery from an HTML page: <link rel="alternate" type="application/rss+xml" href="...">.
import { Parser } from "htmlparser2";
import { resolveUrl } from "./url.js";

const FEED_TYPES = [
  "application/rss+xml",
  "application/atom+xml",
  "application/feed+json",
  "application/json",
  "application/rdf+xml",
  "text/xml",
  "application/xml",
];

export interface DiscoveredFeed {
  url: string;
  title: string | null;
  type: string;
}

function feedLink(
  a: Record<string, string>,
  base: string,
): DiscoveredFeed | null {
  const rels = (a.rel ?? "").toLowerCase().split(/\s+/);
  const type = (a.type ?? "").toLowerCase().split(";")[0].trim();
  if (!rels.includes("alternate") || !FEED_TYPES.includes(type)) return null;
  const url = resolveUrl(a.href, base);
  return url ? { url, title: a.title?.trim() || null, type } : null;
}

export function discoverFeeds(html: string, pageUrl: string): DiscoveredFeed[] {
  const links: Record<string, string>[] = [];
  let base: string | null = null;
  // htmlparser2 decodes attribute entities and copes with any quoting; the whole first 256 KB is read,
  // since some pages put their feed links after <head>.
  const parser = new Parser(
    {
      onopentag(tag, a) {
        if (tag === "link") links.push(a);
        else if (tag === "base" && base === null)
          base = resolveUrl(a.href, pageUrl) ?? pageUrl;
      },
    },
    { decodeEntities: true, lowerCaseAttributeNames: true },
  );
  parser.end(html.slice(0, 256 * 1024));
  const found: DiscoveredFeed[] = [];
  const seen = new Set<string>();
  for (const a of links) {
    const feed = feedLink(a, base ?? pageUrl);
    if (!feed || seen.has(feed.url)) continue;
    seen.add(feed.url);
    found.push(feed);
  }
  // Comment feeds go last when a main feed is also offered.
  const main = found.filter(
    (f) => !/comments?/i.test(f.title ?? "") && !/\/comments\/feed/.test(f.url),
  );
  return main.length
    ? [...main, ...found.filter((f) => !main.includes(f))]
    : found;
}

/** Common feed locations to probe when a page advertises none. */
export function guessFeedUrls(pageUrl: string): string[] {
  const u = new URL(pageUrl);
  return [
    "/feed",
    "/rss",
    "/feed.xml",
    "/rss.xml",
    "/atom.xml",
    "/index.xml",
    "/feed.json",
  ].map((p) => new URL(p, u.origin).toString());
}
