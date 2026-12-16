import assert from "node:assert/strict";
import test from "node:test";
import { normalizePriceHistory } from "../src/features/catalog/model/priceHistory.js";

const offer = {
  storeId: 2,
  storeName: "Rimi",
  cost: 1.29,
  retailCost: 1.49,
  recordedAt: "2026-10-01T22:30:00.1234567Z",
};

test("malformed responses remain errors while empty history is valid", () => {
  assert.throws(() => normalizePriceHistory("invalid"), TypeError);
  assert.deepEqual(normalizePriceHistory([]), []);
});

test("history preserves the response order and price pairs, including tied observations", () => {
  const regular = { ...offer, cost: 1.49, retailCost: null };
  assert.deepEqual(normalizePriceHistory([
    { ...offer, cost: "1.29", retailCost: " 1.49 " },
    regular,
  ]), [offer, regular]);
});

test("history accepts nested stores, price and date aliases, and explicit zero", () => {
  const date = "2024-02-29";
  const timestamp = "2026-10-02T01:30:00+03:00";
  assert.deepEqual(normalizePriceHistory([
    { store: { id: 2, name: "Rimi" }, price: "0.00", date },
    { cost: 0, price: 5, retailCost: 0, timestamp },
  ]), [
    { ...offer, cost: 0, retailCost: null, recordedAt: date },
    { storeId: undefined, storeName: "Unknown store", cost: 0, retailCost: 0, recordedAt: timestamp },
  ]);
});

const invalidAmounts = [null, undefined, "", "  ", false, true, [], -1, "-1", NaN, Infinity, "0x10", "1.2x"];

test("invalid offered prices are skipped without losing valid observations", () => {
  const invalid = invalidAmounts.map((cost) => ({ ...offer, cost }));
  assert.deepEqual(normalizePriceHistory([null, ...invalid, offer]), [offer]);
});

test("an invalid original price leaves the offered price intact", () => {
  for (const retailCost of invalidAmounts) {
    assert.deepEqual(normalizePriceHistory([{ ...offer, retailCost }]), [{ ...offer, retailCost: null }]);
  }
});

test("history rejects impossible calendar dates, invalid offsets and unzoned times", () => {
  const invalid = [
    null, "", "2026-02-29", "2026-04-31T12:00:00Z", "2026-10",
    "2026-10-01T12:00:00", "2026-10-01T25:00:00Z", "2026-10-01T12:00:00+24:00",
  ];
  assert.deepEqual(normalizePriceHistory(invalid.map((recordedAt) => ({ ...offer, recordedAt }))), []);
});
