import assert from "node:assert/strict";
import test from "node:test";
import { createPriceReportStore, priceReportKey } from "../src/features/price-reports/model/priceReportStore.js";

function setup() {
  const calls = [];
  const history = createPriceReportStore((itemId, storeId, signal) => {
    // Deliberately allow an aborted request to resolve after a newer one.
    const request = Promise.withResolvers();
    calls.push({ itemId, storeId, signal, ...request });
    return request.promise;
  });
  const entry = (itemId, storeId) => history.store.getState()[priceReportKey(itemId, storeId)];
  return { ...history, calls, entry };
}

test("invalid or sample IDs never start a history request", () => {
  const { calls, watch } = setup();
  for (const id of [null, undefined, "sample-milk", "", 0, -1, 1.1, 2147483648]) {
    watch(id, 1);
    watch(1, id);
  }
  assert.equal(calls.length, 0);
});

test("readers of the same offer share a request until the last reader closes", () => {
  const { calls, watch, entry } = setup();
  const closeFirst = watch("12", 3);
  const closeSecond = watch(12, "3");
  assert.equal(calls.length, 1);
  assert.equal(entry(12, 3).isLoading, true);
  closeFirst();
  assert.equal(calls[0].signal.aborted, false);
  closeSecond();
  assert.equal(calls[0].signal.aborted, true);
});

test("a submission refresh survives closure, shares its read on reopen and retains only the count", async () => {
  const { calls, watch, refreshAfterSubmission, entry } = setup();
  const close = watch(12, 3);
  calls[0].resolve([]);
  await calls[0].promise;
  const refresh = refreshAfterSubmission(priceReportKey(12, 3));
  close();
  assert.equal(calls[1].signal.aborted, false);
  const closeAgain = watch(12, 3);
  assert.equal(calls.length, 2);
  closeAgain();
  calls[1].resolve([{ storeId: 3 }]);
  await refresh;
  assert.equal(entry(12, 3).count, 1);
  assert.equal(entry(12, 3).reports, undefined);
  const closeFresh = watch(12, 3);
  assert.equal(calls.length, 3);
  closeFresh();
  assert.equal(calls[2].signal.aborted, true);
});

test("history and counts stay separate by product and chain, including repeated observations", async () => {
  const { calls, watch, entry } = setup();
  const close = [watch(12, 3), watch(12, 4), watch(13, 3)];
  const row = { storeId: 3, reportedPrice: 1.15, reportedAtUtc: "2026-12-14T12:55:00Z" };
  assert.deepEqual(calls.map(({ itemId, storeId }) => [itemId, storeId]), [[12, 3], [12, 4], [13, 3]]);
  calls[1].resolve([]);
  calls[2].resolve([row]);
  calls[0].resolve([row, row]);
  await Promise.all(calls.map(({ promise }) => promise));
  assert.deepEqual(entry(12, 3).reports, [row, row]);
  close.forEach((release) => release());
  assert.equal(entry(12, 3).reports, undefined);
  assert.equal(entry(12, 3).count, 2);
  assert.equal(entry(12, 4).count, 0);
  assert.equal(entry(13, 3).count, 1);
});

test("fresh counts win over older catalog responses and stale cleanup timers", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { calls, watch, beginCountUpdate, entry } = setup();
  const stale = beginCountUpdate();
  const close = watch(12, 3);
  calls[0].resolve([]);
  await calls[0].promise;
  close();
  stale(12, 3, 5);
  assert.equal(entry(12, 3).count, 0);
  t.mock.timers.tick(60_000);
  const older = beginCountUpdate();
  const fresh = beginCountUpdate();
  fresh(12, 3, 2);
  older(12, 3, 1);
  fresh(13, 3, 3);
  assert.equal(entry(13, 3), undefined);
  t.mock.timers.tick(4 * 60_000);
  assert.equal(entry(12, 3).count, 2);
  t.mock.timers.tick(60_000);
  assert.equal(entry(12, 3), undefined);
});

test("the five-minute retention period starts after the last visible indicator leaves", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { calls, retainCount, watch, entry } = setup();
  const key = priceReportKey(12, 3);
  const leaveFirst = retainCount(key);
  const leaveLast = retainCount(key);
  assert.equal(calls.length, 0);
  const close = watch(12, 3);
  calls[0].resolve([]);
  await calls[0].promise;
  close();
  leaveFirst();
  t.mock.timers.tick(6 * 60_000);
  assert.equal(entry(12, 3).count, 0);
  leaveLast();
  t.mock.timers.tick(5 * 60_000);
  assert.equal(entry(12, 3), undefined);
});

test("closing and reopening the same offer ignores a late result from the previous dialog", async () => {
  const { calls, watch, entry } = setup();
  const close = watch(12, 3);
  close();
  const closeAgain = watch(12, 3);
  calls[1].resolve([]);
  await calls[1].promise;
  calls[0].resolve([{ storeId: 3 }]);
  await calls[0].promise;
  assert.equal(entry(12, 3).count, 0);
  closeAgain();
});

test("refresh supersedes the pending read, keeps the last count on failure and permits retry", async () => {
  const { calls, watch, refresh, entry } = setup();
  const key = priceReportKey(12, 3);
  const close = watch(12, 3);
  const updated = refresh(key);
  assert.equal(calls[0].signal.aborted, true);
  calls[1].resolve([{ storeId: 3 }]);
  await updated;
  calls[0].reject(new Error("Late failure"));
  await calls[0].promise.catch(() => {});
  assert.equal(entry(12, 3).count, 1);
  assert.equal(entry(12, 3).error, undefined);

  const failed = refresh(key);
  calls[2].resolve([{ storeId: 4 }]);
  await failed;
  assert.match(entry(12, 3).error.message, /Invalid/);
  assert.equal(entry(12, 3).count, 1);
  const retry = refresh(key);
  calls[3].resolve([]);
  await retry;
  assert.equal(entry(12, 3).count, 0);
  assert.equal(entry(12, 3).error, undefined);
  close();
  await refresh(key);
  assert.equal(calls.length, 4);
});
