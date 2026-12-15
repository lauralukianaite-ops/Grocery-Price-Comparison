import assert from "node:assert/strict";
import test from "node:test";
import { needsBasketCheck, withSavedBasketDeadline } from "../src/features/account/useSavedBasketRequest.js";

test("only dispatched writes with uncertain outcomes need a basket check", () => {
  for (const error of [
    new DOMException("Timed out", "TimeoutError"), new TypeError("Failed to fetch"),
    { status: 201 }, { status: 500 }, { status: 502 }, { status: 504 },
  ]) {
    for (const action of ["save-basket", "recalculate", "delete"]) {
      assert.equal(needsBasketCheck(action, error, false), false);
      assert.equal(needsBasketCheck(action, error, true), true);
    }
    assert.equal(needsBasketCheck("check", error, true), false);
  }
});

test("auth, validation and known recalculation failures keep their original handling", () => {
  for (const status of [400, 401, 403, 404, 422, 503]) {
    assert.equal(needsBasketCheck("recalculate", { status }, true), false);
  }
  assert.equal(needsBasketCheck("save-basket", { status: 503 }, true), true);
  assert.equal(needsBasketCheck("save-basket", { error: "login_required" }, false), false);
});

test("the deadline settles even when the operation responds after it was aborted", async () => {
  const controller = new AbortController();
  let requestSignal;
  let finishRequest;
  const request = withSavedBasketDeadline((signal) => {
    requestSignal = signal;
    return new Promise((resolve) => { finishRequest = resolve; });
  }, controller.signal, 5);

  await assert.rejects(request, { name: "TimeoutError" });
  assert.equal(requestSignal.aborted, true);
  assert.equal(controller.signal.aborted, false);

  finishRequest({ id: 42 });
  await assert.rejects(request, { name: "TimeoutError" });
});

test("leaving the page cancels a pending saved basket request", async () => {
  const controller = new AbortController();
  let requestSignal;
  const request = withSavedBasketDeadline((signal) => {
    requestSignal = signal;
    return new Promise(() => {});
  }, controller.signal);

  await Promise.resolve();
  controller.abort();

  await assert.rejects(request, { name: "AbortError" });
  assert.equal(requestSignal.aborted, true);
});

test("successful results and ordinary API errors are preserved", async () => {
  const { signal } = new AbortController();
  const basket = { id: 42 };
  assert.equal(await withSavedBasketDeadline(() => basket, signal), basket);

  const missing = Object.assign(new Error("Request failed (404)."), { status: 404 });
  await assert.rejects(withSavedBasketDeadline(() => { throw missing; }, signal), (error) => error === missing);
});
