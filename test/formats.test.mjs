import test from "node:test";
import assert from "node:assert/strict";
import {
  itemEndTag,
  looksLikeFeed,
  parseDate,
  parseFeed,
  resolveUrl,
  canonicalizeUrl,
  discoverFeeds,
} from "@8beets/feedkit";
const base = "https://news.example/feed";
const version = "https://jsonfeed.org/version/1.1";

test("streaming boundaries distinguish XML entries from JSON and non-feeds", () => {
  for (const [head, end] of [
    [" <feed xmlns='atom'>", "</entry>"],
    ["<rdf:RDF>", "</item>"],
    ["<rss>", "</item>"],
    [" {", null],
    ["<html>", null],
  ])
    assert.equal(itemEndTag(head), end);
  assert.ok(looksLikeFeed("", "Application/Atom+XML; charset=utf-8"));
  assert.ok(looksLikeFeed(JSON.stringify({ version })));
  assert.ok(looksLikeFeed("<rss>"));
  assert.equal(looksLikeFeed("{}"), false);
  assert.equal(looksLikeFeed("<html>"), false);
  assert.throws(() => parseFeed("<!--empty-->", base), { code: "NOT_A_FEED" });
});

test("discovery skips malformed links and falls back to the page for a bad base", () => {
  const links =
    '<link><link rel="alternate"><link rel="alternate" type="text/xml" href="data:bad"><link rel="alternate" type="text/xml" href="/comments/feed">';
  const expected = [
    {
      url: base.replace("/feed", "/comments/feed"),
      title: null,
      type: "text/xml",
    },
  ];
  assert.deepEqual(discoverFeeds(links, base), expected);
  assert.deepEqual(
    discoverFeeds('<base href="http://[">' + links, base),
    expected,
  );
  assert.equal(resolveUrl("http://[", base), null);
  assert.equal(canonicalizeUrl(null), null);
  assert.equal(canonicalizeUrl("relative"), null);
});

test("canonical URLs drop click identifiers and keep other parameters", () => {
  const ids =
    "gclid=1&dclid=1&gbraid=1&wbraid=1&msclkid=1&yclid=1&igshid=1&_hsenc=1&_hsmi=1";
  assert.equal(
    canonicalizeUrl(`https://news.example/p?id=7&${ids}&page=2`),
    "https://news.example/p?id=7&page=2",
  );
});

test("RSS handles permalink identifiers, nested text, raw CDATA and Media RSS groups", () => {
  const { items } = parseFeed(
    `<rss><channel><item><guid>https://news.example/p</guid>
<title>News <!--ignore--><b>&amp;</b> <![CDATA[&amp;]]></title>
<media:group><media:content url="clip" medium="video" fileSize="123" duration="45"/></media:group>
</item><item><guid isPermaLink="false">https://news.example/id</guid><title> </title></item></channel></rss>`,
    base,
  );
  assert.equal(items[0].url, "https://news.example/p");
  assert.equal(items[0].title, "News & &amp;");
  assert.equal(items[0].media.length, 123);
  assert.equal(items[0].media.duration, 45);
  assert.equal(items[1].url, null);
  assert.equal(items[1].title, null);
});

test("date parsing applies zone name offsets and rejects invalid dates", () => {
  const at = (zone) => parseDate(`Sun, 01 Jan 2023 10:00:00 ${zone}`);
  assert.equal(at("CEST"), Date.UTC(2023, 0, 1, 8));
  assert.equal(at("CET"), Date.UTC(2023, 0, 1, 9));
  assert.equal(at("BST"), Date.UTC(2023, 0, 1, 9));
  assert.equal(at("IST"), Date.UTC(2023, 0, 1, 4, 30));
  assert.equal(at("JST"), Date.UTC(2023, 0, 1, 1));
  assert.equal(at("AKST"), Date.UTC(2023, 0, 1, 19));
  // Zones Date.parse already knows, and a name nobody knows.
  assert.equal(at("EST"), Date.UTC(2023, 0, 1, 15));
  assert.equal(at("XYZ"), Date.UTC(2023, 0, 1, 10));
  assert.equal(parseDate("not a date"), null);
  assert.equal(parseDate(""), null);
});

test("Atom resolves text links and media against xml:base and preserves content types", () => {
  const { items } = parseFeed(
    `<feed xml:base="/posts/"><link/><link>home</link>
<entry><link rel="enclosure" href="file.mp3" type="audio/mpeg" length="22"/><link>story</link><content>A &amp; B</content></entry>
<entry><content type="xhtml"> </content><summary type="html">&lt;b&gt;Hi&lt;/b&gt;</summary></entry>
<entry><content> </content></entry>
<entry><content type="xhtml"><div>Post</div></content></entry></feed>`,
    base,
  );
  assert.equal(items[0].guid, "https://news.example/posts/story");
  assert.equal(items[0].media.src, "https://news.example/posts/file.mp3");
  assert.equal(items[0].contentHtml, "A &amp; B");
  assert.equal(items[1].contentHtml, "<b>Hi</b>");
  assert.equal(items[2].contentHtml, null);
  assert.match(items[2].guid, /^fn:/);
  assert.equal(items[3].contentHtml, "<div>Post</div>");
});

test("JSON Feed accepts both author formats and prefers plain content over summary", () => {
  const parse = (items) =>
    parseFeed(JSON.stringify({ version, items }), base).items;
  assert.deepEqual(parse(undefined), []);
  const [post, legacy, empty] = parse([
    {
      id: 0,
      title: "Post",
      authors: [{ name: "New" }],
      author: { name: "Old" },
      content_text: "a < b",
      summary: "ignored",
    },
    { id: "two", author: { name: "Old" }, summary: "Summary" },
    {},
  ]);
  assert.equal(post.guid, "0");
  assert.equal(post.title, "Post");
  assert.equal(post.author, "New");
  assert.equal(post.contentHtml, "<p>a &lt; b</p>");
  assert.equal(legacy.author, "Old");
  assert.equal(legacy.contentHtml, "Summary");
  assert.equal(empty.author, null);
  assert.match(empty.guid, /^fn:/);
});

test("Atom self URLs use the feed location when xml:base is absent", () => {
  const feed = parseFeed(
    '<feed><link rel="self" href="atom.xml"/><entry><updated>2025-01-02T00:00:00Z</updated></entry></feed>',
    base,
  );
  assert.equal(feed.selfUrl, "https://news.example/atom.xml");
  assert.equal(feed.items[0].publishedAt, Date.UTC(2025, 0, 2));
});
test("discovery trims advertised titles", () => {
  const [link] = discoverFeeds(
    '<link rel="alternate" title=" News " type="application/rss+xml" href="rss">',
    base,
  );
  assert.equal(link.title, "News");
});
