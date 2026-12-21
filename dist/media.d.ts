export interface Enclosure {
    url: string | null;
    type?: string | null;
    /** Media RSS's medium attribute ("audio", "video", "image"...). */
    medium?: string | null;
    length?: unknown;
    duration?: unknown;
}
/** itunes:duration: seconds, MM:SS or HH:MM:SS. */
export declare function parseDuration(value: string | null | undefined): number | null;
/**
 * The first enclosure a browser can play (absolute http(s) URL, audio or video), or undefined.
 * `resolve` turns relative URLs into absolute http(s) ones and rejects every other scheme.
 */
export declare function pickMedia(enclosures: Enclosure[], resolve: (href: string | null) => string | null, extra?: {
    duration?: number | null;
    artwork?: string | null;
}): Media | undefined;
/**
 * A key that is the same for one media file however it is wrapped: tracking redirects, scheme, host case
 * and the query string (signed tokens and per-feed tracking values) are dropped. Matched together with
 * the title, so two different files that share a path are not merged.
 */
export declare function mediaKey(src: string): string | null;
/** "audio" or "video" when at least half of a feed's items carry media (the most common kind), else null. */
export declare function feedMediaKind(items: {
    media?: Media;
}[]): MediaKind | null;
/**
 * Images a feed item lists as enclosures (RSS enclosure, Media RSS, Atom rel=enclosure, JSON Feed attachments),
 * in feed order: many webcomic feeds put the strip there rather than in the body. Thumbnails are not included.
 */
export declare function pickImages(enclosures: Enclosure[], resolve: (href: string | null) => string | null): string[];
export type MediaKind = "audio" | "video";
/** One playable enclosure: RSS <enclosure> or Media RSS, Atom rel="enclosure", or a JSON Feed attachment. */
export interface Media {
    kind: MediaKind;
    src: string;
    /** MIME type as the feed declared it, when it did. */
    type: string | null;
    /** Size in bytes as the feed declared it. */
    length: number | null;
    /** Seconds. */
    duration: number | null;
    artwork: string | null;
}
