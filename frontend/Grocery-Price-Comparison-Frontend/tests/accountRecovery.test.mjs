import assert from "node:assert/strict";
import test from "node:test";
import { createAccountRequest } from "../src/features/account/AuthRecoveryContext.js";

function session(overrides = {}) {
  const redirects = [];
  const send = createAccountRequest({
    subject: "alice",
    getAccessTokenSilently: async () => "token",
    getIdTokenClaims: async () => ({ sub: "alice" }),
    onSignIn: (returnTo) => redirects.push(returnTo),
    ...overrides,
  });
  return { send, redirects, signal: new AbortController().signal };
}

const rejectWith = (error) => async () => { throw error; };
const unauthorized = rejectWith({ status: 401 });

test("concurrent protected requests redirect once and never replay the operation", async () => {
  const { send, signal, redirects } = session();
  let calls = 0;
  const request = async (options) => {
    calls++;
    assert.equal(options.headers.Authorization, "Bearer token");
    assert.equal(options.signal, signal);
    throw Object.assign(new Error("Unauthorized"), { status: 401 });
  };
  await Promise.all([send(request, signal), send(request, signal)].map((pending) =>
    assert.rejects(pending, { status: 401 })));
  assert.equal(calls, 2);
  assert.equal(redirects.length, 1);
});

test("expired silent sessions redirect without contacting the API, even when claims are gone", async () => {
  for (const error of ["login_required", "missing_refresh_token", "invalid_grant"]) {
    const { send, signal, redirects } = session({
      getAccessTokenSilently: rejectWith({ error }),
      getIdTokenClaims: async () => undefined,
    });
    await assert.rejects(send(assert.fail, signal), { error });
    assert.equal(redirects.length, 1);
  }
});

test("optional failures leave recovery available for a later explicit action", async () => {
  let tokenReady = false;
  const { send, signal, redirects } = session({
    getAccessTokenSilently: async () => tokenReady ? "token" : undefined,
  });
  await assert.rejects(send(assert.fail, signal, { optional: true }), { error: "login_required" });
  tokenReady = true;
  await assert.rejects(send(unauthorized, signal, { optional: true }), { status: 401 });
  assert.deepEqual(redirects, []);
  await assert.rejects(send(unauthorized, signal, { returnTo: "/basket/42" }), { status: 401 });
  assert.deepEqual(redirects, ["/basket/42"]);
});

test("ordinary failures pass through unchanged without starting sign-in", async () => {
  const { send, signal, redirects } = session();
  for (const failure of [
    { status: 403 }, { status: 404 }, { status: 500 }, { status: 503 },
    new TypeError("Failed to fetch"), new DOMException("Timed out", "TimeoutError"),
  ]) {
    await assert.rejects(send(rejectWith(failure), signal), (error) => error === failure);
  }
  assert.equal(await send(async () => "success", signal), "success");
  assert.deepEqual(redirects, []);
});

test("aborting during token acquisition or API execution suppresses late auth failures", async () => {
  for (const stage of ["token", "api"]) {
    const controller = new AbortController();
    const fail = async () => {
      controller.abort();
      throw stage === "token" ? { error: "login_required" } : { status: 401 };
    };
    const { send, redirects } = session(stage === "token" ? { getAccessTokenSilently: fail } : {});
    await assert.rejects(send(stage === "token" ? assert.fail : fail, controller.signal), { name: "AbortError" });
    assert.deepEqual(redirects, []);
  }
});

test("a changed account blocks stale writes, responses and redirects", async () => {
  let sub = "bob";
  const { send, signal, redirects } = session({ getIdTokenClaims: async () => ({ sub }) });
  await assert.rejects(send(assert.fail, signal), { name: "AbortError" });
  for (const finish of [unauthorized, async () => "old account data"]) {
    sub = "alice";
    await assert.rejects(send(async () => {
      sub = "bob";
      return finish();
    }, signal), { name: "AbortError" });
  }
  assert.deepEqual(redirects, []);
});

test("a late 401 after another tab signs out cannot start recovery", async () => {
  let claims = { sub: "alice" };
  const { send, signal, redirects } = session({ getIdTokenClaims: async () => claims });
  await assert.rejects(send(async () => {
    claims = undefined;
    return unauthorized();
  }, signal), { name: "AbortError" });
  assert.deepEqual(redirects, []);
});

test("a successful request finishing after a 401 cannot verify the expired session", async () => {
  const verified = [];
  const { send, signal, redirects } = session({ onVerified: (operation) => verified.push(operation) });
  await send(async () => {
    await assert.rejects(send(unauthorized, signal), { status: 401 });
    return "old data";
  }, signal);
  assert.equal(redirects.length, 1);
  assert.deepEqual(verified, []);
});

test("cancellation during the final account check suppresses both recovery and verification", async () => {
  for (const request of [unauthorized, async () => "success"]) {
    const controller = new AbortController();
    let checks = 0;
    const { send, redirects } = session({
      getIdTokenClaims: async () => {
        if (++checks === 2) controller.abort();
        return { sub: "alice" };
      },
      onVerified: assert.fail,
    });
    await assert.rejects(send(request, controller.signal), { name: "AbortError" });
    assert.deepEqual(redirects, []);
  }
});
