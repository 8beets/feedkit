// Pick the playable audio or video from the enclosures a feed item lists, whatever the feed format.
const AUDIO_EXT = /\.(mp3|m4a|aac|oga|ogg|opus|wav|flac)$/i;
const VIDEO_EXT = /\.(mp4|m4v|mov|webm|ogv)$/i;
function kindOf(e, src) {
    const type = e.type?.split(";")[0].trim().toLowerCase();
    if (type?.startsWith("audio/"))
        return "audio";
    if (type?.startsWith("video/"))
        return "video";
    if (type && type !== "application/octet-stream")
        return null;
    if (e.medium === "audio" || e.medium === "video")
        return e.medium;
    if (AUDIO_EXT.test(src.pathname))
        return "audio";
    if (VIDEO_EXT.test(src.pathname))
        return "video";
    return null;
}
/** A whole number from a feed attribute, or null when it is missing, zero or not a number. */
function count(value) {
    const n = typeof value === "number"
        ? value
        : typeof value === "string" && /^\s*\d+(\.\d+)?\s*$/.test(value)
            ? Number(value)
            : NaN;
    return Number.isFinite(n) && n > 0 && n < 2 ** 53 ? Math.round(n) : null;
}
/** itunes:duration: seconds, MM:SS or HH:MM:SS. */
export function parseDuration(value) {
    const v = value?.trim();
    if (!v || !/^\d{1,8}(:[0-5]?\d){0,2}(\.\d+)?$/.test(v))
        return null;
    return (Math.round(v.split(":").reduce((seconds, part) => seconds * 60 + Number(part), 0)) || null);
}
/**
 * The first enclosure a browser can play (absolute http(s) URL, audio or video), or undefined.
 * `resolve` turns relative URLs into absolute http(s) ones and rejects every other scheme.
 */
export function pickMedia(enclosures, resolve, extra = {}) {
    for (const e of enclosures) {
        const src = resolve(e.url);
        if (!src || src.length > 8192)
            continue;
        const kind = kindOf(e, new URL(src));
        if (!kind)
            continue;
        const type = e.type?.split(";")[0].trim().toLowerCase().slice(0, 100) || null;
        return {
            kind,
            src,
            type: type === "application/octet-stream" ? null : type,
            length: count(e.length),
            duration: extra.duration ?? count(e.duration),
            artwork: extra.artwork ?? null,
        };
    }
}
// Analytics services that publishers put in front of their audio URLs. Each redirects to the rest of the
// path, and they can be chained, so the same file gets a different URL in every feed that wraps it differently.
const TRACKING_PREFIXES = [
    /^(?:dts\.|www\.)?podtrac\.com\/(?:pts\/)?redirect\.[a-z0-9]+\//,
    /^(?:chrt\.fm|chtbl\.com)\/track\/[^/]+\//,
    /^pdst\.fm\/e\//,
    /^op3\.dev\/e(?:,[^/]*)?\//,
    /^pfx\.vpixl\.com\/[^/]+\//,
    /^(?:verifi\.)?podscribe\.com\/rss\/p\//,
    /^pscrb\.fm\/rss\/p\//,
    /^arttrk\.com\/p\/[^/]+\//,
    /^mgln\.ai\/e\/[^/]+\//,
    /^prfx\.byspotify\.com\/e\//,
    /^claritaspod\.com\/measure\//,
    /^tracking\.swap\.fm\/track\/[^/]+\//,
    /^growx\.podkite\.com\/[^/]+\/[^/]+\//,
];
/**
 * A key that is the same for one media file however it is wrapped: tracking redirects, scheme, host case
 * and the query string (signed tokens and per-feed tracking values) are dropped. Matched together with
 * the title, so two different files that share a path are not merged.
 */
export function mediaKey(src) {
    let rest;
    try {
        const u = new URL(src);
        rest = `${u.hostname.toLowerCase()}${u.pathname}`;
    }
    catch {
        return null;
    }
    for (let i = 0; i < 5; i++) {
        const prefix = TRACKING_PREFIXES.find((re) => re.test(rest));
        if (!prefix)
            break;
        rest = rest
            .replace(prefix, "")
            .replace(/^https?:\/\//i, "")
            .replace(/^(https?)%3a%2f%2f/i, "");
        const slash = rest.indexOf("/");
        rest =
            slash < 0
                ? rest.toLowerCase()
                : rest.slice(0, slash).toLowerCase() + rest.slice(slash);
    }
    return rest.slice(0, 1000);
}
/** "audio" or "video" when at least half of a feed's items carry media (the most common kind), else null. */
export function feedMediaKind(items) {
    const kinds = items.flatMap((i) => (i.media ? [i.media.kind] : []));
    if (!kinds.length || kinds.length * 2 < items.length)
        return null;
    const audio = kinds.filter((k) => k === "audio").length;
    return audio * 2 >= kinds.length ? "audio" : "video";
}
const IMAGE_EXT = /\.(jpe?g|png|gif|webp|avif)$/i;
/**
 * Images a feed item lists as enclosures (RSS enclosure, Media RSS, Atom rel=enclosure, JSON Feed attachments),
 * in feed order: many webcomic feeds put the strip there rather than in the body. Thumbnails are not included.
 */
export function pickImages(enclosures, resolve) {
    const out = [];
    for (const e of enclosures) {
        const src = resolve(e.url);
        if (!src || src.length > 8192 || out.includes(src))
            continue;
        const type = e.type?.split(";")[0].trim().toLowerCase();
        const image = type
            ? type.startsWith("image/")
            : e.medium === "image" || IMAGE_EXT.test(new URL(src).pathname);
        if (image)
            out.push(src);
    }
    return out.slice(0, 50);
}
