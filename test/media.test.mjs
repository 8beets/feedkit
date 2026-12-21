import test from "node:test";
import assert from "node:assert/strict";
import {
  mediaKey,
  pickMedia,
  pickImages,
  parseDuration,
  feedMediaKind,
} from "@8beets/feedkit/media";
import { resolveUrl } from "@8beets/feedkit";

const resolve = (href) => resolveUrl(href, "https://media.example/");
test("chained redirectors and signed URLs share a key without folding path case", () => {
  const key = mediaKey(
    "https://pdst.fm/e/https://op3.dev/e/https%3A%2F%2FCDN.example/Episode.mp3?tracking=1",
  );
  assert.equal(key, "cdn.example/Episode.mp3");
  assert.equal(key, mediaKey("http://cdn.example/Episode.mp3?signature=2"));
  assert.equal(mediaKey("https://pdst.fm/e/CDN.example"), "cdn.example");
  assert.equal(mediaKey("invalid"), null);
});

test("skip invalid and unplayable media and honor explicit MIME over extensions", () => {
  const clip = pickMedia(
    [
      { url: "file:///a" },
      { url: "a".repeat(8193) },
      { url: "a.mp3", type: "text/html" },
      { url: "document.pdf" },
      {
        url: "clip",
        type: "Video/WebM; codecs=vp9",
        length: " 300 ",
        duration: 2.6,
      },
    ],
    resolve,
  );
  assert.deepEqual(clip, {
    kind: "video",
    src: resolve("clip"),
    type: "video/webm",
    length: 300,
    duration: 3,
    artwork: null,
  });
  assert.equal(pickMedia([{ url: "song.OPUS" }], resolve).kind, "audio");
  assert.equal(pickMedia([{ url: "film.mp4?token=1" }], resolve).kind, "video");
});
test("generic binary enclosures use the declared medium and reject invalid counts", () => {
  const clip = pickMedia(
    [
      {
        url: "clip",
        medium: "audio",
        type: "application/octet-stream",
        length: "bad",
        duration: 0,
      },
    ],
    resolve,
  );
  assert.equal(clip.kind, "audio");
  assert.equal(clip.type, null);
  assert.equal(clip.length, null);
  assert.equal(clip.duration, null);
  assert.equal(parseDuration("00:00"), null);
});
test("image enclosures preserve order, filter schemes and collapse duplicates", () => {
  assert.deepEqual(
    pickImages(
      [
        { url: "data:invalid" },
        { url: "cover", medium: "image" },
        { url: "/cover", medium: "image" },
        { url: "p.webp" },
      ],
      resolve,
    ),
    [resolve("cover"), resolve("p.webp")],
  );
});
test("a feed needs playable media on at least half the items", () => {
  const video = { media: { kind: "video" } };
  assert.equal(feedMediaKind([]), null);
  assert.equal(feedMediaKind([video, {}, {}]), null);
  assert.equal(feedMediaKind([video, {}]), "video");
});
