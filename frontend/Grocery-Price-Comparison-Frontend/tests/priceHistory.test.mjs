import assert from "node:assert/strict";
import test from "node:test";
import { buildPriceHistoryModel, normalizePriceHistory } from "../src/features/catalog/model/priceHistory.js";
import { getSeededProduct } from "../src/features/catalog/seededProducts.js";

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

test("daily rows use UTC and the latest valid observation regardless of input order", () => {
  const points = [
    { ...offer, recordedAt: "2026-10-02T10:00:00Z", cost: 1.19 },
    { ...offer, recordedAt: "2026-10-02T01:30:00+03:00" },
    { ...offer, recordedAt: "2026-10-01T10:00:00Z", cost: 1.59, retailCost: null },
    { ...offer, recordedAt: "2026-10-02T12:00:00Z", cost: -1 },
  ];
  const model = buildPriceHistoryModel(points);
  assert.deepEqual(model, buildPriceHistoryModel([...points].reverse()));
  const [store] = model.series;
  assert.deepEqual(model.data, [
    { recordedAt: "2026-10-01", [store.key]: 1.29, [store.originalKey]: 1.49 },
    { recordedAt: "2026-10-02", [store.key]: 1.19, [store.originalKey]: 1.49 },
  ]);
});

test("reversed timestamps within the same millisecond keep the newest observation", () => {
  const { data, series: [store] } = buildPriceHistoryModel([
    offer,
    { ...offer, recordedAt: "2026-10-01T22:30:00.1234566Z", cost: 1.59, retailCost: null },
  ]);
  assert.equal(data[0][store.key], offer.cost);
  assert.equal(data[0][store.originalKey], offer.retailCost);
});

test("a later regular price clears the entire discount, including on an exact timestamp tie", () => {
  const regular = { ...offer, cost: 1.59, retailCost: null };
  for (const recordedAt of [offer.recordedAt, "2026-10-01T23:59:59Z"]) {
    const { data, series: [store] } = buildPriceHistoryModel([offer, { ...regular, recordedAt }]);
    assert.deepEqual(data, [{ recordedAt: "2026-10-01", [store.key]: 1.59, [store.originalKey]: null }]);
    assert.deepEqual(store.originalRuns, []);
  }
});

test("only higher originals qualify, even when the discount rounds to zero percent", () => {
  const points = [100, 99, 100.01].map((retailCost, index) => ({
    ...offer, recordedAt: `2026-10-0${index + 1}`, cost: 100, retailCost,
  }));
  const { data, series: [store] } = buildPriceHistoryModel(points);
  assert.deepEqual(data.map((row) => row[store.originalKey]), [null, null, 100.01]);
  assert.deepEqual(store.originalRuns, [{ start: 2, end: 3 }]);
});

test("discounts cross month boundaries but break on regular days and skipped dates", () => {
  const points = ["2026-09-30", "2026-10-01", "2026-10-02", "2026-10-03", "2026-10-05"]
    .map((recordedAt, index) => ({ ...offer, recordedAt, retailCost: index === 2 ? null : 1.49 }));
  const { data, series: [store] } = buildPriceHistoryModel(points);
  assert.equal(data.length, 5);
  assert.deepEqual(store.originalRuns, [
    { start: 0, end: 2 }, { start: 3, end: 4 }, { start: 4, end: 5 },
  ]);
});

test("only the store missing a day has a break, even if stores share a display name", () => {
  const other = { ...offer, storeId: 3, cost: 1.09, retailCost: 1.39 };
  const { data, series } = buildPriceHistoryModel([
    offer, other, { ...other, recordedAt: "2026-10-02" },
    { ...offer, recordedAt: "2026-10-03" }, { ...other, recordedAt: "2026-10-03" },
  ]);
  assert.equal(series.length, 2);
  const [first, second] = series;
  assert.equal(data[1][first.key], undefined);
  assert.equal(data[1][second.key], 1.09);
  assert.equal(data[1][second.originalKey], 1.39);
  assert.deepEqual(first.originalRuns, [{ start: 0, end: 1 }, { start: 2, end: 3 }]);
  assert.deepEqual(second.originalRuns, [{ start: 0, end: 3 }]);
});

test("calendar dates in sample history stay literal and store names can stand in for IDs", () => {
  const { priceHistory } = getSeededProduct("sample-whole-milk");
  const { data, series } = buildPriceHistoryModel(priceHistory.map((point) => ({ ...point, storeId: null })));
  assert.equal(data[0].recordedAt, priceHistory[0].recordedAt);
  assert.deepEqual(series.map((store) => store.name), ["Fresh Market", "Daily Grocer"]);
  assert.equal(data[0][series[0].key], priceHistory[0].cost);
  assert.deepEqual(buildPriceHistoryModel([]), { data: [], series: [] });
});
