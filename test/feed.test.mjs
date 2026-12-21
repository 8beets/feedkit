import test from "node:test";
import assert from "node:assert/strict";
import {
  parseFeed,
  FeedParseError,
  MAX_ITEMS,
  canonicalizeUrl,
} from "@8beets/feedkit";
import { discoverFeeds, guessFeedUrls } from "@8beets/feedkit/discovery";
import { parseDuration, feedMediaKind } from "@8beets/feedkit/media";
import {
  maxAgeSeconds,
  nextInterval,
  retryAfterSeconds,
  backoffMinutes,
} from "@8beets/feedkit/schedule";
const url = "https://updates.example/rss";
test("RSS preserves CDATA and resolves media", () => {
  const { items } = parseFeed(
    '<rss><channel><item><description><![CDATA[<em>Listen</em>]]></description><enclosure url="/song.mp3" type="audio/mpeg"/><enclosure url="art.jpg" type="image/jpeg"/></item></channel></rss>',
    url,
  );
  assert.equal(items[0].contentHtml, "<em>Listen</em>");
  assert.equal(feedMediaKind(items), "audio");
  assert.equal(items[0].media.src, "https://updates.example/song.mp3");
  assert.deepEqual(items[0].images, ["https://updates.example/art.jpg"]);
  assert.equal(parseDuration("1:01:02"), 3662);
});
test("RDF items are siblings of channel", () => {
  const feed = parseFeed(
    '<rdf:RDF><channel/><item rdf:about="id"><title>A &amp; B</title></item></rdf:RDF>',
    url,
  );
  assert.equal(feed.kind, "rdf");
  assert.equal(feed.items[0].guid, "id");
  assert.equal(feed.items[0].title, "A & B");
});
test("Atom resolves xml:base and escapes plain text", () => {
  const [item] = parseFeed(
    '<feed xml:base="/posts/"><entry><link href="one"/><content>&lt;b&gt;</content></entry></feed>',
    url,
  ).items;
  assert.equal(item.url, "https://updates.example/posts/one");
  assert.equal(item.contentHtml, "&lt;b&gt;");
});
test("JSON Feed handles video and bounds the result", () => {
  const items = Array(MAX_ITEMS + 1).fill({
    attachments: [{ mime_type: "video/mp4", url: "clip.mp4" }],
  });
  const feed = parseFeed(
    JSON.stringify({ version: "https://jsonfeed.org/version/1.1", items }),
    url,
  );
  assert.equal(feed.items.length, MAX_ITEMS);
  assert.equal(feedMediaKind(feed.items), "video");
});
test("errors carry stable codes", () => {
  for (const [body, code] of [
    ["{", "INVALID_JSON"],
    ["{}", "NOT_JSON_FEED"],
    ["<html/>", "NOT_A_FEED"],
  ])
    assert.throws(
      () => parseFeed(body, url),
      (e) => e instanceof FeedParseError && e.code === code,
    );
});
test("discovery respects base, filters schemes and deduplicates", () => {
  const link = (href) =>
    '<link rel="alternate" type="application/atom+xml" href="' + href + '">';
  const links = discoverFeeds(
    '<base href="/news/">' + link("atom") + link("atom") + link("data:,x"),
    url,
  );
  assert.deepEqual(
    links.map((l) => l.url),
    ["https://updates.example/news/atom"],
  );
  assert.ok(guessFeedUrls(url).includes(url));
  assert.equal(canonicalizeUrl(url + "?utm_source=x#y"), url);
});
test("cache hints and retry delays use seconds, scheduling uses minutes", () => {
  assert.equal(maxAgeSeconds("public, s-maxage=60"), 60);
  assert.equal(
    nextInterval({
      current: 60,
      newItems: 2,
      outcome: "changed",
      cacheControl: "max-age=7200",
    }),
    120,
  );
  assert.equal(retryAfterSeconds("Thu, 01 Jan 1970 00:01:00 GMT", 0), 60);
  assert.equal(backoffMinutes(1, 30, 7200), 120);
});
