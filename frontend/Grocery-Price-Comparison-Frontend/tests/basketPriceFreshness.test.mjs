import assert from "node:assert/strict";
import test from "node:test";
import { formatBasketPriceDate, isBasketPriceOutdated } from "../src/features/basket/model/basketPriceFreshness.js";

const now = new Date("2026-11-18T10:00:00Z");

test("the displayed October fennel price is historical while November avocado is fresh", () => {
  const fennel = { cost: 0.49, recordedAt: "2026-10-13T07:57:32.571478Z" };
  const avocado = { cost: 0.63, recordedAt: "2026-11-14T10:55:51.5324Z" };
  assert.equal(isBasketPriceOutdated(fennel, now), true);
  assert.equal(isBasketPriceOutdated(avocado, now), false);
  const label = formatBasketPriceDate(fennel);
  assert.match(label, /13/);
  assert.match(label, /Oct/);
  assert.match(label, /2026/);
});

test("freshness uses the same inclusive UTC-midnight boundary as the basket API", () => {
  assert.equal(isBasketPriceOutdated({ recordedAt: "2026-11-04T00:00:00Z" }, now), false);
  assert.equal(isBasketPriceOutdated({ recordedAt: "2026-11-03T23:59:59.999Z" }, now), true);
});

test("missing price dates are not misrepresented as a known old observation", () => {
  for (const offer of [null, {}, { recordedAt: "invalid" }]) {
    assert.equal(isBasketPriceOutdated(offer, now), false);
    assert.equal(formatBasketPriceDate(offer), "Unknown date");
  }
});
