import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { parseFeed } from "@8beets/feedkit";
import { fetchFeed, isPublicAddress, readFeed } from "@8beets/feedkit/fetch";
import { fetchFeed as webFetchFeed } from "../dist/fetch.js";
import { pinnedFetch } from "../dist/pinned-fetch.js";

const url = "https://news.example/feed";
const rss = (n, body = "") =>
  `<?xml version="1.0"?><rss><channel><title>News</title>${Array.from({ length: n }, (_, i) => `<item><guid>${i}</guid><description>${body}</description></item>`).join("")}</channel></rss>`;
const bytes = (text) => new TextEncoder().encode(text);

/** A response that arrives in chunks, and records what was downloaded and whether it was cancelled. */
function streamed(data, size, contentType = "application/rss+xml") {
  const seen = { bytes: 0, cancelled: false };
  const body = new ReadableStream(
    {
      pull(controller) {
        if (seen.bytes >= data.length) return controller.close();
        const chunk = data.subarray(seen.bytes, seen.bytes + size);
        seen.bytes += chunk.length;
        controller.enqueue(chunk);
      },
      cancel() {
        seen.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return {
    seen,
    response: new Response(body, { headers: { "content-type": contentType } }),
  };
}

const read = async (data, size = 64, contentType, options) =>
  readFeed(streamed(data, size, contentType).response, options);

/** Answers from a map of URL to Response, and records the requests. */
function fakeFetch(routes) {
  const calls = [];
  const fetch = async (href, init) => {
    calls.push({ href, init, headers: new Headers(init.headers) });
    const route = routes[href];
    return typeof route === "function" ? route(init) : route;
  };
  return { fetch, calls };
}
const redirect = (location, status = 302) =>
  new Response(status === 308 ? null : "moved", {
    status,
    headers: location ? { location } : {},
  });

async function serve(t, handler) {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return server.address().port;
}

test("reading stops after maxItems and cancels the download", async () => {
  const { response, seen } = streamed(bytes(rss(4000, "x".repeat(5000))), 65536);
  const { text, truncated } = await readFeed(response);
  assert.equal(truncated, true);
  assert.equal(seen.cancelled, true);
  assert.ok(seen.bytes < 1.2 * 1024 * 1024);
  const feed = parseFeed(text, url);
  assert.equal(feed.title, "News");
  assert.equal(feed.items.length, 200);
  assert.equal(feed.items.at(-1).guid, "199");
});

test("the cut does not depend on how the feed arrives", async () => {
  const atom = `<feed><title>é</title>${"<entry><id>é</id></entry>".repeat(300)}</feed>`;
  for (const [xml, options] of [
    [rss(300), { maxItems: 7 }],
    [rss(300), { maxItems: 250 }],
    [rss(3), { maxItems: 3 }],
    [rss(300), { maxBytes: 9001 }],
    [rss(30), { maxBytes: 500 }],
    [atom, { maxBytes: 5003 }],
    [atom, {}],
  ]) {
    const whole = await read(bytes(xml), Infinity, undefined, options);
    assert.equal(whole.truncated, true);
    assert.match(whole.text, /<\/(item|entry)>$/);
    assert.ok(xml.startsWith(whole.text));
    for (const size of [1, 7, 1000])
      assert.deepEqual(await read(bytes(xml), size, undefined, options), whole);
  }
  const kept = await read(bytes(rss(300)), 64, undefined, { maxItems: 250 });
  assert.equal(parseFeed(kept.text, url, { maxItems: 250 }).items.length, 250);
  assert.equal(parseFeed(kept.text, url).items.length, 200);
});

test("short feeds, JSON Feed and pages are read whole", async () => {
  const json = JSON.stringify({
    version: "https://jsonfeed.org/version/1.1",
    items: Array.from({ length: 5 }, (_, id) => ({ id })),
  });
  for (const text of [rss(3), rss(150), json, "<html>".padEnd(9000), "x"])
    for (const size of [10, 100000])
      assert.deepEqual(
        await read(bytes(text), size, undefined, { maxBytes: text.length }),
        { text, truncated: false },
      );
  assert.equal(parseFeed(json, url, { maxItems: 2 }).items.length, 2);
  assert.deepEqual(await readFeed(new Response(null)), {
    text: "",
    truncated: false,
  });
});

test("a body over maxBytes without a complete item is refused and cancelled", async () => {
  for (const text of ["<html>".padEnd(9000), rss(1, "x".repeat(9000))]) {
    const { response, seen } = streamed(bytes(text), 100);
    await assert.rejects(readFeed(response, { maxBytes: 8000 }), {
      name: "FeedFetchError",
      code: "TOO_LARGE",
      status: null,
    });
    assert.equal(seen.cancelled, true);
  }
  for (const options of [{ maxBytes: 0 }, { maxBytes: NaN }, { maxItems: 0 }])
    await assert.rejects(readFeed(new Response("x"), options), RangeError);
  assert.throws(() => parseFeed(rss(1), url, { maxItems: NaN }), RangeError);
});

test("the charset comes from the bytes, then the header, then the document", async () => {
  const latin1 = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
  const utf16 = (text, big) => {
    const data = Buffer.from(text, "utf16le");
    return new Uint8Array(big ? data.swap16() : data);
  };
  const xml = (encoding) =>
    `<?xml version="1.0" encoding="${encoding}"?><rss><channel><title>Café</title></channel></rss>`;
  for (const [data, type] of [
    [latin1(xml("ISO-8859-1"))],
    [latin1(xml("utf-8")), 'text/xml; charset="iso-8859-1"'],
    [latin1(`<meta charset=windows-1252>${xml("").slice(30)}`), "text/html"],
    [bytes("\ufeff" + xml("iso-8859-1")), "text/xml; charset=iso-8859-1"],
    [bytes(xml("utf-16"))],
    [bytes(xml("made-up"))],
    [utf16("\ufeff" + xml("utf-16"))],
    [utf16("\ufeff" + xml("utf-16"), true)],
    [utf16(xml("utf-16"))],
    [utf16(xml("utf-16"), true)],
  ])
    for (const size of [1, 4096])
      assert.match((await read(data, size, type)).text, /<title>Café</);
});

test("only addresses on the public internet are public", () => {
  for (const address of [
    "8.8.8.8",
    "172.32.0.1",
    "2606:4700::1111",
    "::ffff:8.8.8.8",
    "64:ff9b::808:808",
  ])
    assert.equal(isPublicAddress(address), true, address);
  for (const address of [
    "0.0.0.0",
    "10.0.0.1",
    "100.64.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "192.168.1.1",
    "198.18.0.1",
    "224.0.0.1",
    "255.255.255.255",
    "168.63.129.16",
    "::",
    "::1",
    "::127.0.0.1",
    "::ffff:10.0.0.1",
    "64:ff9b::a00:1",
    "64:ff9b:1::808:808",
    "2002:a00:1::",
    "2001:db8::1",
    "fc00::1",
    "fd00:ec2::254",
    "fe80::1%eth0",
    "fec0::1",
    "ff02::1",
    "news.example",
    "",
  ])
    assert.equal(isPublicAddress(address), false, address);
});

test("unsafe URLs are refused before any request", async () => {
  const { fetch, calls } = fakeFetch({});
  for (const [input, code] of [
    ["feed", "INVALID_URL"],
    ["file:///etc/passwd", "UNSUPPORTED_SCHEME"],
    ["https://me:secret@news.example/", "URL_HAS_CREDENTIALS"],
    ["https://:secret@news.example/", "URL_HAS_CREDENTIALS"],
    ["http://127.0.0.1/", "PRIVATE_ADDRESS"],
    ["http://2130706433/", "PRIVATE_ADDRESS"],
    ["http://0x7f.1/", "PRIVATE_ADDRESS"],
    ["http://0177.0.0.1./", "PRIVATE_ADDRESS"],
    ["http://[::1]/", "PRIVATE_ADDRESS"],
    ["http://[::ffff:7f00:1]/", "PRIVATE_ADDRESS"],
    ["http://localhost/", "PRIVATE_ADDRESS"],
    ["http://intranet./", "PRIVATE_ADDRESS"],
    ["http://a.LOCALHOST./", "PRIVATE_ADDRESS"],
    ["http://metadata.google.internal/", "PRIVATE_ADDRESS"],
    ["http://nas.home.arpa/", "PRIVATE_ADDRESS"],
  ])
    await assert.rejects(webFetchFeed(input, { fetch }), { code }, input);
  assert.equal(calls.length, 0);
});

test("a public feed is fetched with the caller's headers", async () => {
  const { fetch, calls } = fakeFetch({
    [url]: () => new Response(rss(2), { headers: { etag: '"1"' } }),
    "https://1.1.1.1/": () => new Response(rss(1)),
    "https://[2606:4700::1111]/": () => new Response(rss(1)),
  });
  const feed = await webFetchFeed(url, {
    fetch,
    headers: { "User-Agent": "reader" },
    maxItems: 1,
  });
  assert.equal(feed.status, 200);
  assert.equal(feed.url, url);
  assert.equal(feed.permanentUrl, null);
  assert.equal(feed.truncated, true);
  assert.equal(feed.headers.get("etag"), '"1"');
  assert.equal(parseFeed(feed.text, feed.url).items.length, 1);
  assert.equal(calls[0].headers.get("user-agent"), "reader");
  assert.match(calls[0].headers.get("accept"), /rss\+xml/);
  assert.equal(calls[0].init.redirect, "manual");
  const resolve = () => assert.fail("IP addresses need no DNS");
  for (const literal of ["https://1.1.1.1/", "https://[2606:4700::1111]/"])
    assert.ok((await webFetchFeed(literal, { fetch, resolve })).text);
  await webFetchFeed(url, { fetch, headers: [["Accept", "text/xml"]] });
  assert.equal(calls.at(-1).headers.get("accept"), "text/xml");
});

test("the runtime's fetch is the default outside Node.js", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(rss(1)));
  assert.equal((await webFetchFeed(url)).text, rss(1));
});

test("unchanged feeds and errors are reported with their status", async () => {
  const at = (response) => ({ fetch: async () => response });
  const same = await webFetchFeed(url, at(new Response(null, { status: 304 })));
  assert.equal(same.status, 304);
  assert.equal(same.text, null);
  const { response, seen } = streamed(bytes("later"), 1);
  const busy = new Response(response.body, {
    status: 503,
    headers: { "retry-after": "120" },
  });
  await assert.rejects(webFetchFeed(url, at(busy)), {
    code: "HTTP_STATUS",
    status: 503,
    retryAfter: "120",
    message: "HTTP_STATUS: 503",
  });
  assert.equal(seen.cancelled, true);
});

test("every redirect is checked, and only leading permanent ones are remembered", async () => {
  const { fetch, calls } = fakeFetch({
    [url]: () => redirect("/moved", 301),
    "https://news.example/moved": () =>
      redirect("https://cdn.example/feed", 308),
    "https://cdn.example/feed": () => redirect("/today", 302),
    "https://cdn.example/today": () => redirect("/now", 301),
    "https://cdn.example/now": () => new Response(rss(1)),
    "https://evil.example/": () => redirect("http://169.254.169.254/latest"),
    "https://evil.example/file": () => redirect("file:///etc/passwd"),
    "https://odd.example/": () => redirect(null),
    "https://odd.example/bad": () => redirect("https://"),
    "https://odd.example/loop": () => redirect("/loop"),
  });
  const headers = { Authorization: "secret", Cookie: "a=b", "X-Id": "1" };
  const feed = await webFetchFeed(url, { fetch, headers });
  assert.equal(feed.url, "https://cdn.example/now");
  assert.equal(feed.permanentUrl, "https://cdn.example/feed");
  const sent = (name) => calls.map((call) => call.headers.get(name));
  assert.deepEqual(sent("x-id"), Array(5).fill("1"));
  // Credentials stay with the site they were meant for.
  assert.deepEqual(sent("authorization"), ["secret", "secret", null, null, null]);
  assert.deepEqual(sent("cookie"), ["a=b", "a=b", null, null, null]);

  for (const [input, code] of [
    ["https://evil.example/", "PRIVATE_ADDRESS"],
    ["https://evil.example/file", "UNSUPPORTED_SCHEME"],
    ["https://odd.example/", "INVALID_REDIRECT"],
    ["https://odd.example/bad", "INVALID_REDIRECT"],
    ["https://odd.example/loop", "TOO_MANY_REDIRECTS"],
  ])
    await assert.rejects(webFetchFeed(input, { fetch }), { code });
  await assert.rejects(webFetchFeed(url, { fetch, maxRedirects: 3 }), {
    code: "TOO_MANY_REDIRECTS",
  });
  assert.ok(await webFetchFeed(url, { fetch, maxRedirects: 4 }));
});

test("redirects that the runtime hides are refused", async () => {
  const hidden = Object.defineProperty(new Response(), "type", {
    value: "opaqueredirect",
  });
  await assert.rejects(webFetchFeed(url, { fetch: async () => hidden }), {
    code: "OPAQUE_REDIRECT",
  });
});

test("resolve refuses a name when any of its addresses is private", async () => {
  const { fetch, calls } = fakeFetch({
    [url]: () => redirect("https://inside.example/"),
    "https://inside.example/": () => new Response(rss(1)),
  });
  const names = {
    "news.example": ["93.184.215.14"],
    "inside.example": ["93.184.215.14", "10.0.0.1"],
    "gone.example": [],
  };
  const resolve = async (hostname, signal) => {
    assert.ok(signal instanceof AbortSignal);
    return names[hostname];
  };
  await assert.rejects(webFetchFeed(url, { fetch, resolve }), {
    code: "PRIVATE_ADDRESS",
  });
  assert.equal(calls.length, 1);
  await assert.rejects(webFetchFeed("https://gone.example/", { fetch, resolve }), {
    code: "HOST_NOT_FOUND",
  });
  assert.ok(
    await webFetchFeed(url, { fetch, resolve, allowPrivateAddresses: true }),
  );
});

test("Node.js refuses names that resolve to private addresses when connecting", async (t) => {
  const port = await serve(t, () => assert.fail("must not connect"));
  // The real lookup, on a name that is not recognisably local.
  const lookup = (_, options, callback) =>
    options.all
      ? callback(null, [
          { address: "93.184.215.14", family: 4 },
          { address: "127.0.0.1", family: 4 },
        ])
      : callback(null, "127.0.0.1", 4);
  const input = `http://rebind.example:${port}/`;
  await assert.rejects(fetchFeed(input, { fetch: pinnedFetch(lookup) }), {
    code: "PRIVATE_ADDRESS",
  });
  const single = (name, options, callback) =>
    lookup(name, { ...options, all: false }, callback);
  await assert.rejects(fetchFeed(input, { fetch: pinnedFetch(single) }), {
    code: "PRIVATE_ADDRESS",
  });
  // The default fetch does the same with the system's own lookup.
  await assert.rejects(pinnedFetch()(`http://localhost:${port}/`, {}), {
    code: "PRIVATE_ADDRESS",
  });
  await assert.rejects(fetchFeed("http://localhost/"), {
    code: "PRIVATE_ADDRESS",
  });
});

test("Node.js connects to the very address it checked", async (t) => {
  const port = await serve(t, (request, response) => {
    assert.equal(request.headers.host, `news.example:${port}`);
    assert.equal(request.headers["x-id"], "1");
    if (request.url === "/old") {
      response.writeHead(301, { location: "/feed" }).end();
      return;
    }
    response.writeHead(200, { "content-encoding": "gzip" });
    response.end(gzipSync(rss(500, "x".repeat(2000))));
  });
  const checked = [];
  let lookups = 0;
  const lookup = (_, options, callback) => {
    lookups++;
    callback(null, [{ address: "127.0.0.1", family: 4 }]);
  };
  const fetch = pinnedFetch(lookup, (address) => checked.push(address) > 0);
  const feed = await fetchFeed(`http://news.example:${port}/old`, {
    fetch,
    headers: { "X-Id": "1" },
  });
  assert.equal(feed.url, `http://news.example:${port}/feed`);
  assert.equal(parseFeed(feed.text, feed.url).items.length, 200);
  assert.equal(checked.length, lookups);
  assert.ok(checked.every((address) => address === "127.0.0.1"));
});

test("Node.js passes connection errors on", async () => {
  const lookup = (_, options, callback) =>
    callback(Object.assign(new Error("no such host"), { code: "ENOTFOUND" }));
  await assert.rejects(
    fetchFeed("http://gone.example/", { fetch: pinnedFetch(lookup) }),
    (error) => error instanceof TypeError && error.cause.code === "ENOTFOUND",
  );
});

test("private feeds can be allowed, and time limits cover the body", async (t) => {
  const port = await serve(t, (request, response) => {
    response.writeHead(200);
    response.write(rss(1));
    if (request.url !== "/slow") response.end();
  });
  const allowPrivateAddresses = true;
  const feed = await fetchFeed(`http://127.0.0.1:${port}/`, {
    allowPrivateAddresses,
  });
  assert.deepEqual(feed.text, rss(1));
  const slow = `http://127.0.0.1:${port}/slow`;
  await assert.rejects(
    fetchFeed(slow, { allowPrivateAddresses, timeoutMs: 100 }),
    { name: "TimeoutError" },
  );
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 50);
  await assert.rejects(
    fetchFeed(slow, { allowPrivateAddresses, signal: stop.signal }),
    { name: "AbortError" },
  );
});
