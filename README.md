# Feedkit

TypeScript utilities for RSS 2.0, RSS 1.0 (RDF), Atom, JSON Feed and OPML.
Feedkit runs in modern browsers, edge runtimes and Node.js. The ESM entry points
have no side effects. Your application controls persistence and rendering, and can use its own
HTTP client or the optional fetcher below.

## Install

```sh
npm install @8beets/feedkit
```

To try an unreleased revision, install `github:8beets/feedkit#<commit>`. The repository
includes compiled JavaScript and declarations, so this works with lifecycle scripts disabled.

## Read a feed

```ts
import { parseFeed } from "@8beets/feedkit";

const xml = "<rss><channel><item><title>Hello</title></item></channel></rss>";
const feed = parseFeed(xml, "https://example.org/rss");
console.log(feed.kind, feed.items[0].title); // rss Hello
```

Pass the final feed URL as the base for relative links. Items include a stable
`guid`, nullable URL, title, author, HTML and publication time in milliseconds
since the Unix epoch. Audio and video enclosures expose `media` with duration
in seconds. Image enclosures appear in `images`. The parser returns up to
200 items in source order, or `maxItems` when you pass it as a third argument:
`parseFeed(xml, url, { maxItems: 50 })`. Limit input bytes before parsing, validate URLs
before fetching them and sanitize untrusted HTML before rendering.

`canonicalizeUrl(url)` gives a key for spotting duplicate articles: it drops the fragment,
`utm_*` parameters and the click identifiers added by ad networks and mailing tools.

Catch `FeedParseError` and inspect `code` for `NOT_A_FEED`, `INVALID_JSON` or
`NOT_JSON_FEED`. XML parsing tolerates incomplete documents.

## Fetch a feed

```ts
import { parseFeed } from "@8beets/feedkit";
import { fetchFeed, FeedFetchError } from "@8beets/feedkit/fetch";
import { retryAfterSeconds } from "@8beets/feedkit/schedule";

try {
  const res = await fetchFeed("https://example.org/rss", {
    headers: { "User-Agent": "MyReader/1.0", "If-None-Match": '"saved-etag"' }
  });
  if (res.text !== null) {
    const feed = parseFeed(res.text, res.url);
    console.log(feed.title, res.headers.get("etag"), res.permanentUrl);
  }
} catch (error) {
  if (!(error instanceof FeedFetchError)) throw error; // network errors and timeouts
  console.log(error.code, error.status, retryAfterSeconds(error.retryAfter));
}
```

The body is decoded as it downloads. After `maxItems` items (200) or `maxBytes` bytes (5 MiB,
counted after decompression) the download is cancelled, and `text` ends after the last complete item
with `truncated` set. A podcast with thousands of episodes therefore costs about as much as a short
feed. Only RSS and Atom can stop part way. JSON Feed and web pages over `maxBytes` throw `TOO_LARGE`,
as does a feed whose first item doesn't fit. To keep more than 200 items, pass the same `maxItems`
to `parseFeed`.

A 304 gives `text: null`. Other statuses outside 2xx throw `HTTP_STATUS`. `permanentUrl` is the
address to save when the feed has moved for good. `timeoutMs` (15 seconds) covers redirects and the
body. `maxRedirects` is 5. Authorization and Cookie headers are not sent on to another origin.

The charset comes from the byte order mark, then the Content-Type header, then the XML declaration
or HTML meta tag, and falls back to UTF-8.

If you already have a `Response`, `readFeed(response, { maxItems, maxBytes })` does the reading alone.
Use it in browsers, where redirects can't be inspected and `fetchFeed` throws `OPAQUE_REDIRECT`.

### Private addresses

A server that fetches URLs supplied by users can be tricked into requesting its own network.
`fetchFeed` checks the URL and every redirect on all runtimes. It refuses schemes other than HTTP
and HTTPS, URLs with credentials, private and reserved IP addresses in any notation, and local names
such as `localhost` and `*.internal`. A public name can still resolve to a private address, and
protection against that depends on the runtime:

| Runtime | Names that resolve to a private address |
| --- | --- |
| Node.js 22.19 or later | Refused. The check runs inside the connection's own DNS lookup, so the address checked is the address used and DNS rebinding doesn't work. |
| Cloudflare Workers | Not checked by Feedkit, because Workers can't pin an address. When deployed, [Cloudflare blocks them](https://developers.cloudflare.com/workers/runtime-apis/fetch/#outbound-fetch-ip-protections) and you get `HTTP_STATUS`. Local `workerd` and self-hosted instances depend on their own network settings. |
| Deno, Bun and other runtimes | **Not checked** unless you pass `resolve`. Also restrict outbound traffic in the runtime or firewall. |

`resolve` receives a hostname and returns all its IP addresses. If any is private, the request is
refused. The runtime then looks the name up again to connect, so an attacker who controls the DNS
server can answer differently the second time. It narrows the gap but doesn't close it.

```ts
import { resolve4, resolve6 } from "node:dns/promises";

const resolve = async (hostname: string) =>
  (await Promise.allSettled([resolve4(hostname), resolve6(hostname)]))
    .flatMap(result => (result.status === "fulfilled" ? result.value : []));
```

Passing your own `fetch` replaces the check that Node.js makes when connecting. Do that only if yours
is protected, or combine it with `resolve`. On Node.js the default connects directly and ignores proxy
settings. Bundle server code with the `node` export condition, or you get the build without the
connection check. `allowPrivateAddresses` turns every check off, for tests and feeds on your own network.

These checks can't recognise a private service on a public address. Block those with a firewall.

## Discover feeds and handle media

```ts
import { discoverFeeds, guessFeedUrls } from "@8beets/feedkit/discovery";
import { feedMediaKind, parseDuration } from "@8beets/feedkit/media";

const page = "https://example.org/";
const html = '<link rel="alternate" type="application/rss+xml" href="/rss">';
const links = discoverFeeds(html, page);
const candidates = links.length ? links.map(link => link.url) : guessFeedUrls(page);
console.log(candidates, parseDuration("01:30")); // ["https://example.org/rss"] 90
```

Discovery examines the first 256 Ki characters, resolves the HTML base URL,
removes duplicates and ranks comment feeds last. `feedMediaKind(feed.items)`
classifies feeds where at least half the items have playable enclosures.

## Import and export OPML

```ts
import { buildOpml, parseOpmlDocument, flattenOpml, stringifyOpml } from "@8beets/feedkit/opml";

const xml = buildOpml("Subscriptions", [{
  name: "Music",
  feeds: [{ title: "Live", xmlUrl: "https://example.org/live.xml", htmlUrl: null }]
}]);
const tree = parseOpmlDocument(xml);
const subscriptions = flattenOpml(tree, { deduplicate: true });
tree.head.title = "My music";
const updated = stringifyOpml(tree);
```

Read OPML 1.0, 1.1 and 2.0 as a string or bytes. Byte input supports UTF-16
byte order marks and XML encoding declarations supported by TextDecoder,
with UTF-8 fallback. Output is OPML 2.0. The tree preserves nested outlines,
custom outline and root attributes and simple text fields in the head.
Formatting, comments and arbitrary extension elements are discarded.

`parseOpml(xml, options)` combines parsing and flattening. Each entry keeps
its first named ancestor folder. By default duplicates remain in order.
Set `deduplicate` to retain the first occurrence of each trimmed feed URL.
Both parsers accept `maxBytes` (8 MiB), `maxEntries` (50,000 outlines including
folders) and `maxDepth` (128 levels below body or head). Limits throw RangeError.

## Schedule polling

```ts
import { nextInterval, grownInterval, backoffMinutes, retryAfterSeconds } from "@8beets/feedkit/schedule";

const current = grownInterval(60);
const minutes = nextInterval({
  current, outcome: "changed", newItems: 2, cacheControl: "max-age=3600"
});
const retryMinutes = backoffMinutes(1, 30, retryAfterSeconds("7200"));
```

Grow the interval once per attempt. Pass recent publication timestamps in
`publishedAt` to adapt to publishing frequency. Normal intervals range from
30 minutes to 12 hours. Error backoff caps at 24 hours.

## Development

Run `npm ci` and `npm test` with Node.js 26. Commit regenerated `dist` files
alongside source changes. CI checks the build and package.

CI requires 100% line, function and branch coverage of the shipped JavaScript.
Pull requests compare coverage against the base commit and report Kimün health
and functions above cyclomatic complexity 15 as advisory findings.

## Releasing

Use Conventional Commits for commits and squash titles. After checks pass on main,
[release-action](https://github.com/8beets/release-action) runs semantic-release, which creates
a patch for `fix:` or `perf:`, a minor for `feat:`, and a major for a breaking change such as
`feat!:`. Documentation and CI changes alone skip release.

It tags the verified commit, writes the notes to GitHub Releases and publishes to npm with
provenance when the repository variable `PUBLISH_TO_NPM` is `true`. npm trusted publishing must
name this repository, workflow `release.yml` and environment `npm`. The version in the repository
stays at `0.0.0-development`; the release sets it while packaging.

After a failure, check the tag and npm before retrying. A rerun skips a version whose tag exists.

Licensed under Apache-2.0.
