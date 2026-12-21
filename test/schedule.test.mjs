import test from "node:test";
import assert from "node:assert/strict";
import {
  grownInterval,
  medianGapMinutes,
  nextInterval,
  retryAfterSeconds,
  backoffMinutes,
  maxAgeSeconds,
} from "@8beets/feedkit/schedule";

test("polling uses the median gap despite unsorted dates, missing dates and an outlier", () => {
  const publishedAt = [0, 720, null, 240, 480, 5000].map((m) =>
    m === null ? null : m * 60000,
  );
  assert.equal(medianGapMinutes(publishedAt), 240);
  assert.equal(
    nextInterval({
      current: 240,
      outcome: "changed",
      newItems: 2,
      publishedAt,
    }),
    60,
  );
  assert.equal(
    nextInterval({
      current: 240,
      outcome: "changed",
      newItems: 2,
      publishedAt,
      cacheControl: "max-age=7200",
    }),
    120,
  );
});

test("sparse and unchanged feeds respect the interval bounds", () => {
  assert.equal(grownInterval(120), 150);
  assert.equal(grownInterval(700), 720);
  assert.equal(medianGapMinutes([0, null, 1]), null);
  assert.equal(
    nextInterval({ current: 120, outcome: "changed", newItems: 1 }),
    60,
  );
  assert.equal(
    nextInterval({ current: 40, outcome: "changed", newItems: 1 }),
    30,
  );
  assert.equal(
    nextInterval({ current: 150, outcome: "unchanged", newItems: 0 }),
    150,
  );
  assert.equal(maxAgeSeconds("no-cache"), null);
});

test("retry delays support dates and seconds and cap exponential backoff", () => {
  const date = "Mon, 01 Jan 2024 00:00:00 GMT";
  assert.equal(retryAfterSeconds(date, Date.parse(date) + 1000), 0);
  assert.equal(retryAfterSeconds(date, Date.parse(date) - 45000), 45);
  assert.equal(retryAfterSeconds(" 120 "), 120);
  assert.equal(retryAfterSeconds("invalid"), null);
  assert.equal(retryAfterSeconds(null), null);
  assert.equal(backoffMinutes(2, 30, null), 120);
  assert.equal(backoffMinutes(3, 30, 36000), 600);
  assert.equal(backoffMinutes(20, 30, null), 1440);
});
