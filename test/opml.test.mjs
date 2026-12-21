import test from "node:test";
import assert from "node:assert/strict";
import {
  parseOpml,
  parseOpmlDocument,
  flattenOpml,
  stringifyOpml,
  buildOpml,
} from "@8beets/feedkit/opml";
const feed =
  '<outline text="A &amp; B" xmlUrl="https://example.org/rss" color="red"/>';
const xml =
  '<opml version="1.1" lang="en"><head><title>Arts</title></head><body><outline text="Music"><outline text="Live">' +
  feed +
  "</outline></outline>" +
  feed +
  "</body></opml>";
test("upgrade versions and preserve metadata and nested outlines", () => {
  for (const version of ["1.0", "1.1", "2.0"]) {
    const doc = parseOpmlDocument(xml.replace("1.1", version));
    assert.equal(doc.version, version);
    assert.equal(
      doc.outlines[0].children[0].children[0].attributes.color,
      "red",
    );
    assert.deepEqual(parseOpmlDocument(stringifyOpml(doc)), {
      ...doc,
      version: "2.0",
    });
    assert.deepEqual(
      flattenOpml(doc).map((x) => x.folder),
      ["Music", null],
    );
    assert.equal(parseOpml(xml, { deduplicate: true }).length, 1);
  }
});
test("flat export escapes labels and URLs", () => {
  const f = {
    title: '"< &',
    htmlUrl: null,
    xmlUrl: "https://example.org/?a&b",
  };
  assert.deepEqual(parseOpml(buildOpml("List", [{ name: null, feeds: [f] }])), [
    { ...f, folder: null },
  ]);
});
test("tolerate truncated input and declared legacy encoding", () => {
  const bytes = Buffer.from(
    '<?xml version="1.0" encoding="iso-8859-1"?><opml><body><outline text="Café" xmlUrl="x"/>',
    "latin1",
  );
  assert.equal(parseOpml(bytes)[0].title, "Café");
});
test("reject non-OPML, unsafe names and oversized input", () => {
  assert.throws(() => parseOpml("<html/>"), /Not an OPML/);
  for (const opts of [
    { maxDepth: 2 },
    { maxBytes: 10 },
    { maxEntries: 3 },
    { maxDepth: NaN },
  ])
    assert.throws(() => parseOpml(xml, opts), RangeError);
  const doc = parseOpmlDocument(xml);
  doc.head["bad name"] = "x";
  assert.throws(() => stringifyOpml(doc), /Invalid XML/);
});
