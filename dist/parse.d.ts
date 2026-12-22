import type { Media } from "./media.js";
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
export declare class FeedParseError extends Error {
    readonly problem: {
        code: ParseCode;
        reason?: string;
    };
    constructor(problem: ParseCode | {
        code: ParseCode;
        reason?: string;
    });
    get code(): ParseCode;
}
/** Items kept from one fetch; feeds list newest first, so the rest are old episodes or posts. */
export declare const MAX_ITEMS = 200;
export interface ParseOptions {
    /** Items to return, in source order. Default 200. */
    maxItems?: number;
}
export declare function checkMaxItems(maxItems: number): void;
/**
 * The closing tag of one item in an XML feed whose start is `head`, or null for JSON Feed and anything else.
 * Reading can stop after MAX_ITEMS of these, so a podcast with years of episodes costs no more than a short feed.
 */
export declare function itemEndTag(head: string): string | null;
export declare function parseDate(v: string | null): number | null;
export declare function looksLikeFeed(body: string, contentType: string | null): boolean;
export declare function parseFeed(body: string, feedUrl: string, { maxItems }?: ParseOptions): ParsedFeed;
