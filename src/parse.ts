// Parse RSS 2.0, RSS 1.0 (RDF), Atom and JSON Feed into one shape.
import type { Media } from "./media.js";
import { escapeUTF8 } from "entities";
import {
  attr,
  child,
  children,
  innerXml,
  parseXml,
  text,
  type Element,
} from "./xml.js";
import { resolveUrl } from "./url.js";
import {
  parseDuration,
  pickImages,
  pickMedia,
  type Enclosure,
} from "./media.js";

export interface ParsedItem {
  media?: Media;
  /** Images listed as enclosures. */
  images?: string[];
  guid: string;
  url: string | null;
  title: string | null;
  author: string | null;
  contentHtml: string | null;
  publishedAt: number | null;
}

export interface ParsedFeed {
  kind: "rss" | "atom" | "rdf" | "json";
  title: string | null;
  siteUrl: string | null;
  /** The address the feed gives for itself (Atom rel="self", JSON Feed feed_url), when it gives one. */
  selfUrl?: string | null;
  description: string | null;
  items: ParsedItem[];
}

/** The body isn't a feed we can read: NOT_A_FEED, INVALID_JSON or NOT_JSON_FEED. */
export type ParseCode = "NOT_A_FEED" | "INVALID_JSON" | "NOT_JSON_FEED";
export class FeedParseError extends Error {
  readonly problem: { code: ParseCode; reason?: string };
  constructor(problem: ParseCode | { code: ParseCode; reason?: string }) {
    const p = typeof problem === "string" ? { code: problem } : problem;
    super(p.reason ? p.code + ": " + p.reason : p.code);
    this.problem = p;
  }
  get code() {
    return this.problem.code;
  }
}

/** Items kept from one fetch; feeds list newest first, so the rest are old episodes or posts. */
export const MAX_ITEMS = 200;

export interface ParseOptions {
  /** Items to return, in source order. Default 200. */
  maxItems?: number;
}

export function checkMaxItems(maxItems: number) {
  if (!(maxItems >= 1)) throw new RangeError("Invalid maxItems");
}

/**
 * The closing tag of one item in an XML feed whose start is `head`, or null for JSON Feed and anything else.
 * Reading can stop after MAX_ITEMS of these, so a podcast with years of episodes costs no more than a short feed.
 */
export function itemEndTag(head: string): string | null {
  const start = head.trimStart();
  if (start.startsWith("{")) return null;
  const root = start.match(/<(rss|rdf:RDF|feed)[\s>]/i)?.[1]?.toLowerCase();
  if (root === "feed") return "</entry>";
  return root ? "</item>" : null;
}

/**
 * Offsets of zone names seen in feeds that Date.parse rejects (it knows GMT, UTC and the US zones).
 * Ambiguous names take their most common meaning: BST is British Summer Time, IST is India.
 */
const ZONE_OFFSETS = new Map([
  ["WET", "+0000"],
  ["WEST", "+0100"],
  ["BST", "+0100"],
  ["CET", "+0100"],
  ["MET", "+0100"],
  ["MEZ", "+0100"],
  ["CEST", "+0200"],
  ["MEST", "+0200"],
  ["MESZ", "+0200"],
  ["EET", "+0200"],
  ["EEST", "+0300"],
  ["MSK", "+0300"],
  ["SAST", "+0200"],
  ["PKT", "+0500"],
  ["IST", "+0530"],
  ["HKT", "+0800"],
  ["SGT", "+0800"],
  ["AWST", "+0800"],
  ["JST", "+0900"],
  ["KST", "+0900"],
  ["ACST", "+0930"],
  ["ACDT", "+1030"],
  ["AEST", "+1000"],
  ["AEDT", "+1100"],
  ["NZST", "+1200"],
  ["NZDT", "+1300"],
  ["AKST", "-0900"],
  ["AKDT", "-0800"],
  ["HST", "-1000"],
]);

export function parseDate(v: string | null): number | null {
  if (typeof v !== "string" || !v) return null;
  const t = Date.parse(v);
  if (!Number.isNaN(t)) return t;
  // Swap a zone name for its offset. Names not listed are read as GMT.
  const t2 = Date.parse(
    v.replace(
      /\s+([A-Z]{3,5})\s*$/,
      (_, zone: string) => ` ${ZONE_OFFSETS.get(zone) ?? "GMT"}`,
    ),
  );
  return Number.isNaN(t2) ? null : t2;
}

export function looksLikeFeed(
  body: string,
  contentType: string | null,
): boolean {
  const ct = (contentType ?? "").toLowerCase();
  if (/(rss|atom|feed)\+(xml|json)/.test(ct)) return true;
  const head = body.slice(0, 2048).trimStart();
  if (head.startsWith("{"))
    return /"version"\s*:\s*"https:\/\/jsonfeed\.org/.test(body.slice(0, 4096));
  return /<(rss|feed|rdf:RDF)[\s>]/i.test(head);
}

export function parseFeed(
  body: string,
  feedUrl: string,
  { maxItems = MAX_ITEMS }: ParseOptions = {},
): ParsedFeed {
  checkMaxItems(maxItems);
  const trimmed = body.trimStart();
  if (trimmed.startsWith("{")) return parseJsonFeed(trimmed, feedUrl, maxItems);
  const root = parseXml(body);
  if (root?.name === "rss")
    return parseRss(
      child(root, "channel"),
      children(child(root, "channel"), "item").slice(0, maxItems),
      feedUrl,
      "rss",
    );
  // RSS 1.0 keeps its items next to the channel rather than in it.
  if (root?.name === "rdf:RDF")
    return parseRss(
      child(root, "channel"),
      children(root, "item").slice(0, maxItems),
      feedUrl,
      "rdf",
    );
  if (root?.name === "feed") return parseAtom(root, feedUrl, maxItems);
  throw new FeedParseError("NOT_A_FEED");
}

/** Spread into an item: the images field only when there are some. */
const images = (list: string[]) => (list.length ? { images: list } : {});

const firstText = (els: Element[]) => els.map(text).find(Boolean) ?? null;

/** Media RSS <media:content>, loose or inside <media:group> (YouTube and many video casts use the group). */
function mediaRss(el: Element): Enclosure[] {
  return [
    ...children(el, "media:content"),
    ...children(child(el, "media:group"), "media:content"),
  ].map((m) => ({
    url: attr(m, "url"),
    type: attr(m, "type"),
    medium: attr(m, "medium"),
    length: attr(m, "fileSize"),
    duration: attr(m, "duration"),
  }));
}

const thumbnail = (el: Element) =>
  attr(
    child(el, "media:thumbnail") ??
      child(child(el, "media:group"), "media:thumbnail"),
    "url",
  );

function parseRss(
  ch: Element | null,
  itemEls: Element[],
  feedUrl: string,
  kind: "rss" | "rdf",
): ParsedFeed {
  const siteUrl = resolveUrl(firstText(children(ch, "link")), feedUrl);
  const base = siteUrl ?? feedUrl;
  const cover = resolveUrl(
    attr(child(ch, "itunes:image"), "href") ??
      text(child(child(ch, "image"), "url")),
    feedUrl,
  );
  const items = itemEls.map((it) => parseRssItem(it, feedUrl, base, cover));
  const selfUrl = ch && selfLink(ch, "atom:link", feedUrl);
  return {
    kind,
    title: text(child(ch, "title")),
    siteUrl,
    selfUrl,
    description: text(child(ch, "description")),
    items,
  };
}

function rssMedia(it: Element, feedUrl: string, cover: string | null) {
  const enclosures = children(it, "enclosure").map((e): Enclosure => ({
    url: attr(e, "url"),
    type: attr(e, "type"),
    length: attr(e, "length"),
  }));
  const all = [...enclosures, ...mediaRss(it)];
  const media = pickMedia(all, (href) => resolveUrl(href, feedUrl), {
    duration: parseDuration(text(child(it, "itunes:duration"))),
    artwork:
      resolveUrl(
        attr(child(it, "itunes:image"), "href") ?? thumbnail(it),
        feedUrl,
      ) ?? cover,
  });
  return {
    ...(media && { media }),
    ...images(pickImages(all, (href) => resolveUrl(href, feedUrl))),
  };
}

function parseRssItem(
  it: Element,
  feedUrl: string,
  base: string,
  cover: string | null,
): ParsedItem {
  const link = resolveUrl(firstText(children(it, "link")), base);
  const guidEl = child(it, "guid");
  const guidText = text(guidEl);
  // A guid stands in for a missing <link> only when it is a permalink that looks like a URL.
  const isPermalink =
    attr(guidEl, "isPermaLink") !== "false" &&
    /^https?:\/\//i.test(guidText ?? "");
  const url =
    link ?? (guidText && isPermalink ? resolveUrl(guidText, base) : null);
  const content =
    text(child(it, "content:encoded")) ??
    text(child(it, "description")) ??
    text(child(it, "itunes:summary"));
  const title = text(child(it, "title"));
  const published = parseDate(
    text(child(it, "pubDate")) ?? text(child(it, "dc:date")),
  );
  return {
    ...rssMedia(it, feedUrl, cover),
    guid:
      guidText ??
      attr(it, "rdf:about") ??
      url ??
      fallbackGuid(title, published, content),
    url,
    title,
    author: text(child(it, "dc:creator")) ?? text(child(it, "author")),
    contentHtml: content,
    publishedAt: published,
  };
}

/** `<link rel="self" href>` (or `<atom:link>` inside RSS). */
function selfLink(parent: Element, tag: string, base: string): string | null {
  const href = attr(
    children(parent, tag).find((l) => attr(l, "rel") === "self") ?? null,
    "href",
  );
  return href ? resolveUrl(href, base) : null;
}

function atomLink(
  parent: Element,
  base: string,
  rel = "alternate",
): string | null {
  for (const l of children(parent, "link")) {
    const href = attr(l, "href");
    if (!href) {
      const t = text(l); // RSS-style <link>url</link> inside Atom
      if (t) return resolveUrl(t, base);
      continue;
    }
    if ((attr(l, "rel") ?? "alternate") === rel) return resolveUrl(href, base);
  }
  return null;
}

function atomContent(el: Element | null): string | null {
  if (!el) return null;
  const type = attr(el, "type") ?? "text";
  if (type === "xhtml") return innerXml(el).trim() || null;
  const t = text(el);
  if (!t) return null;
  return type === "text" ? escapeUTF8(t) : t;
}

function parseAtom(
  feed: Element,
  feedUrl: string,
  maxItems: number,
): ParsedFeed {
  const xmlBase = attr(feed, "xml:base");
  const base = (xmlBase && resolveUrl(xmlBase, feedUrl)) || feedUrl;
  const siteUrl = atomLink(feed, base);
  const feedAuthor = text(child(child(feed, "author"), "name"));
  const cover = resolveUrl(
    text(child(feed, "logo")) ?? text(child(feed, "icon")),
    base,
  );
  const items = children(feed, "entry")
    .slice(0, maxItems)
    .map((e): ParsedItem => {
      const url = atomLink(e, base);
      const enclosures = children(e, "link")
        .filter((l) => attr(l, "rel") === "enclosure")
        .map((l): Enclosure => ({
          url: attr(l, "href"),
          type: attr(l, "type"),
          length: attr(l, "length"),
        }));
      const all = [...enclosures, ...mediaRss(e)];
      const media = pickMedia(all, (href) => resolveUrl(href, base), {
        artwork: resolveUrl(thumbnail(e), base) ?? cover,
      });
      const content =
        atomContent(child(e, "content")) ?? atomContent(child(e, "summary"));
      const title = text(child(e, "title"));
      const published = parseDate(
        text(child(e, "published")) ?? text(child(e, "updated")),
      );
      return {
        ...(media && { media }),
        guid:
          text(child(e, "id")) ??
          url ??
          fallbackGuid(title, published, content),
        url,
        title,
        author: text(child(child(e, "author"), "name")) ?? feedAuthor,
        ...images(pickImages(all, (href) => resolveUrl(href, base))),
        contentHtml: content,
        publishedAt: published,
      };
    });
  return {
    kind: "atom",
    title: text(child(feed, "title")),
    siteUrl,
    selfUrl: selfLink(feed, "link", feedUrl),
    description: text(child(feed, "subtitle")),
    items,
  };
}

type JsonObject = Record<string, unknown>;
const isObject = (v: unknown): v is JsonObject =>
  !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : null);
const objects = (v: unknown): JsonObject[] =>
  Array.isArray(v) ? v.filter(isObject) : [];

function parseJsonFeed(
  body: string,
  feedUrl: string,
  maxItems: number,
): ParsedFeed {
  let doc: unknown;
  try {
    doc = JSON.parse(body);
  } catch (e) {
    throw new FeedParseError({
      code: "INVALID_JSON",
      reason: (e as Error).message,
    });
  }
  if (
    !isObject(doc) ||
    !str(doc.version)?.startsWith("https://jsonfeed.org/version/")
  ) {
    throw new FeedParseError("NOT_JSON_FEED");
  }
  const siteUrl = resolveUrl(str(doc.home_page_url), feedUrl);
  const entries: unknown[] = Array.isArray(doc.items) ? doc.items : [];
  const items = entries
    .slice(0, maxItems)
    .filter(isObject)
    .map((it) => parseJsonItem(it, feedUrl, doc.icon));
  return {
    kind: "json",
    title: str(doc.title),
    siteUrl,
    selfUrl: resolveUrl(str(doc.feed_url), feedUrl),
    description: str(doc.description),
    items,
  };
}

function jsonMedia(it: JsonObject, feedUrl: string, icon: unknown) {
  const attachments = objects(it.attachments);

  const enclosures = attachments.map((a): Enclosure => ({
    url: str(a?.url),
    type: str(a?.mime_type),
    length: a?.size_in_bytes,
    duration: a?.duration_in_seconds,
  }));
  const media = pickMedia(enclosures, (href) => resolveUrl(href, feedUrl), {
    artwork: resolveUrl(str(it.image) ?? str(icon), feedUrl),
  });
  return {
    ...(media && { media }),
    ...images(pickImages(enclosures, (href) => resolveUrl(href, feedUrl))),
  };
}

/** HTML content, else plain text as a paragraph, else the summary. */
function jsonContent(it: JsonObject): string | null {
  const plain = str(it.content_text);
  return (
    str(it.content_html) ??
    (plain ? `<p>${escapeUTF8(plain)}</p>` : str(it.summary))
  );
}

/** JSON Feed 1.1 lists authors; 1.0 had a single author. */
function jsonAuthor(it: JsonObject): string | null {
  return (
    str(objects(it.authors)[0]?.name) ??
    (isObject(it.author) ? str(it.author.name) : null)
  );
}

function parseJsonItem(
  it: JsonObject,
  feedUrl: string,
  icon: unknown,
): ParsedItem {
  const url = resolveUrl(str(it.url) ?? str(it.external_url), feedUrl);
  const content = jsonContent(it);
  const published = parseDate(str(it.date_published) ?? str(it.date_modified));
  const title = typeof it.title === "string" ? it.title : null;
  return {
    ...jsonMedia(it, feedUrl, icon),
    guid:
      typeof it.id === "number" || typeof it.id === "string"
        ? String(it.id)
        : (url ?? fallbackGuid(title, published, content)),
    url,
    title,
    author: jsonAuthor(it),
    contentHtml: content,
    publishedAt: published,
  };
}

function fallbackGuid(
  title: string | null,
  published: number | null,
  content: string | null,
): string {
  // Stable, deterministic id for items without guid/id/link (FNV-1a over the fields).
  const s = `${title ?? ""}|${published ?? ""}|${(content ?? "").slice(0, 500)}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `fn:${h.toString(16)}`;
}
