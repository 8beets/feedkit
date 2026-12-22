# Feedkit

TypeScript utilities for RSS 2.0, RSS 1.0 (RDF), Atom, JSON Feed and OPML.
Feedkit runs in modern browsers, edge runtimes and Node.js. The ESM entry points
have no side effects. Your application controls HTTP, persistence and rendering.

## Install from Git

```sh
npm install git+https://github.com/8beets/feedkit.git
```

Append `#<commit>` to pin a revision. The repository includes compiled JavaScript
and declarations so Git installs work with lifecycle scripts disabled.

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
200 items in source order. Limit input bytes before parsing, validate URLs
before fetching them and sanitize untrusted HTML before rendering.

Catch `FeedParseError` and inspect `code` for `NOT_A_FEED`, `INVALID_JSON` or
`NOT_JSON_FEED`. XML parsing tolerates incomplete documents.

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
semantic-release creates a patch for `fix:` or `perf:`, a minor for `feat:`, and a major
for a breaking change such as `feat!:`. Documentation and CI changes alone skip release.

With no existing release tag, semantic-release starts at 1.0.0 on the first
release-worthy change. It updates the changelog and package version in a release commit.
Keep the generated dist files in sync with the source.

To enable npm publishing, publish the initial package manually, configure npm
trusted publishing for `8beets/feedkit`, workflow `release.yml`, environment `npm`,
and set the repository variable `PUBLISH_TO_NPM` to `true`.
The semantic-release npm plugin publishes with OIDC and automatic provenance.
After a failure, check the tag and npm before retrying. If the tag already exists,
rerunning semantic-release may skip the version. Reconcile any missing publication first.

Licensed under Apache-2.0.
