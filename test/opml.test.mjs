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

test("OPML decoding accepts both UTF-16 byte orders and preserves literal head text", () => {
  const source =
    "<opml><head><title><![CDATA[Café &amp;]]> &amp; Tea</title></head><body/></opml>";
  const le = Buffer.from("\uFEFF" + source, "utf16le");
  for (const bytes of [
    le,
    Buffer.from(le).swap16(),
    Buffer.from('<?xml version="1.0" encoding="unknown"?>' + source),
  ]) {
    assert.equal(parseOpmlDocument(bytes).head.title, "Café &amp; & Tea");
  }
  assert.throws(
    () => parseOpmlDocument(le, { maxBytes: le.length - 1 }),
    /byte limit/,
  );
  assert.throws(() => parseOpmlDocument("<opml><head/></opml>"), /Not an OPML/);
});
test("unfiled subscriptions retain site URLs and feed parents do not become folders", () => {
  const entry = {
    title: "News",
    xmlUrl: "https://site.example/rss",
    htmlUrl: "https://site.example/",
  };
  assert.equal(
    parseOpml(buildOpml("List", [{ name: "Science", feeds: [entry] }]))[0]
      .folder,
    "Science",
  );
  assert.deepEqual(
    parseOpml(buildOpml("List", [{ name: null, feeds: [entry] }])),
    [{ ...entry, folder: null }],
  );
  const list = parseOpml(
    '<opml><body><outline title="Parent" xmlUrl="a"><outline xmlUrl="b"/></outline></body></opml>',
  );
  assert.equal(list[1].title, null);
  assert.equal(list[1].folder, null);
});

test("extension outlines do not consume the entry limit or change the active folder", () => {
  const source = `<opml><body>
    <outline text="Science">
      <extension><outline xmlUrl="ignored"/></extension>
      <outline xmlUrl="journal"/>
    </outline>
    <outline xmlUrl="news"/>
  </body></opml>`;
  const entries = parseOpml(source, { maxEntries: 3 });
  assert.deepEqual(
    entries.map(({ xmlUrl, folder }) => [xmlUrl, folder]),
    [
      ["journal", "Science"],
      ["news", null],
    ],
  );
});
