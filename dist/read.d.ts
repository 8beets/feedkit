export interface ReadOptions {
    /** Bytes to read, after decompression. Default 5 MiB. */
    maxBytes?: number;
    /** Items to read from an RSS or Atom feed. Default 200. */
    maxItems?: number;
}
export interface FeedText {
    text: string;
    /** Reading stopped at a limit, and `text` ends after the last complete item before it. */
    truncated: boolean;
}
/**
 * Read a feed as it downloads and stop after `maxItems` items or `maxBytes` bytes, cancelling the rest.
 * Only RSS and Atom can stop part way: JSON Feed and web pages over `maxBytes` throw TOO_LARGE.
 */
export declare function readFeed(response: Response, { maxBytes, maxItems }?: ReadOptions): Promise<FeedText>;
