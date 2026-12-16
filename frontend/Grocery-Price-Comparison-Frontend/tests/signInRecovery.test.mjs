import assert from "node:assert/strict";
import test from "node:test";
import { createAccountRequest } from "../src/features/account/AuthRecoveryContext.js";
import { createSignInRecovery } from "../src/features/account/signInRecovery.js";

const returnTo = "/account/saved-baskets/42?from=account#result";
const recovery = { returnTo, reauthenticate: true, operation: "travel-settings" };

function tab() {
  const data = new Map();
  return {
    location: { origin: "https://app.example.test" },
    sessionStorage: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
      removeItem: (key) => data.delete(key),
    },
    data,
  };
}

test("recovery survives a full callback and a second 401 stops on the original page", async () => {
  const browser = tab();
  createSignInRecovery(browser).start(recovery);
  const callback = createSignInRecovery(browser);
  assert.equal(callback.finish({}, "alice"), returnTo);
  const page = createSignInRecovery(browser);
  const outcomes = [];
  const send = createAccountRequest({
    subject: "alice",
    getAccessTokenSilently: async () => "fresh-token",
    getIdTokenClaims: async () => ({ sub: "alice" }),
    onSignIn: () => outcomes.push(page.verifying(returnTo, "alice") ? "stop" : "redirect"),
    onVerified: (operation) => page.verified(returnTo, "alice", operation),
  });
  const { signal } = new AbortController();
  await send(async () => "basket", signal);
  await send(async () => "optional", signal, { optional: true, operation: recovery.operation });
  await assert.rejects(send(async () => { throw { status: 401 }; }, signal, recovery), { status: 401 });
  assert.deepEqual(outcomes, ["stop"]);
  assert.equal(page.verifying(returnTo, "alice"), true);
});

test("only success for the original operation, user and destination clears recovery", () => {
  const browser = tab();
  const page = createSignInRecovery(browser);
  page.finish(recovery, "alice");
  assert.equal(page.verifying(returnTo, "bob"), false);
  assert.equal(page.verifying("/account", "alice"), false);
  page.verified(returnTo, "bob", recovery.operation);
  page.verified("/account", "alice", recovery.operation);
  page.verified(returnTo, "alice", "read");
  assert.equal(page.verifying(returnTo, "alice"), true);
  page.verified(returnTo, "alice", recovery.operation);
  assert.equal(browser.data.size, 0);
  assert.equal(page.verifying(returnTo, "alice"), false);
});

test("failed callbacks retain a safe destination even if Auth0 omits appState", () => {
  const browser = tab();
  createSignInRecovery(browser).start(recovery);
  const page = createSignInRecovery(browser);
  assert.deepEqual(page.failed(undefined), recovery);
  assert.equal(page.failed({ returnTo: "https://external.example" }).returnTo, "/account");
  page.clear();
  assert.deepEqual(page.failed(undefined), { returnTo: "/account" });
  assert.equal(browser.data.size, 0);
});

test("signup email is limited to the matching pending callback and never becomes verification state", () => {
  const browser = tab();
  const page = createSignInRecovery(browser);
  page.start(recovery);
  page.rememberSignup("signup-state", "new@example.test");
  const callback = createSignInRecovery(browser);
  assert.equal(callback.signupEmail(undefined), undefined);
  assert.equal(callback.signupEmail("another-state"), undefined);
  assert.equal(callback.signupEmail("signup-state"), "new@example.test");
  assert.deepEqual(callback.failed(undefined), recovery);
  assert.equal(callback.finish({}, "alice"), returnTo);
  assert.equal(callback.signupEmail("signup-state"), undefined);
  assert.equal(callback.verifying(returnTo, "alice"), true);
  assert.doesNotMatch([...browser.data.values()].join(""), /new@example/);
});

test("expired signup recovery discards the email", () => {
  const browser = tab();
  const page = createSignInRecovery(browser);
  page.start({ returnTo });
  page.rememberSignup("signup-state", "new@example.test");
  const [[key, value]] = browser.data;
  browser.data.set(key, JSON.stringify({ ...JSON.parse(value), expiresAt: 1 }));
  assert.equal(page.signupEmail("signup-state"), undefined);
  assert.equal(browser.data.size, 0);
});

test("ordinary sign-in and cancellation leave no pending verification", () => {
  const page = createSignInRecovery(tab());
  page.start({ returnTo });
  assert.equal(page.finish({ returnTo }, "alice"), returnTo);
  assert.equal(page.verifying(returnTo, "alice"), false);
  assert.equal(page.finish({ returnTo: "/sign-in" }, "alice"), "/");
  page.finish(recovery, "alice");
  page.clear();
  assert.equal(page.verifying(returnTo, "alice"), false);
});

test("expired or malformed browser state cannot redirect or suppress a new attempt", () => {
  const browser = tab();
  const page = createSignInRecovery(browser);
  page.start(recovery);
  const [key] = browser.data.keys();
  browser.data.set(key, JSON.stringify({ ...recovery, phase: "pending", expiresAt: 1 }));
  assert.equal(page.failed().returnTo, "/account");
  browser.data.set(key, "{");
  assert.equal(createSignInRecovery(browser).finish({}, "alice"), "/");
});

test("Auth0 appState and in-memory verification still work when storage is disabled", () => {
  const browser = tab();
  Object.defineProperty(browser, "sessionStorage", { get() { throw new Error("unavailable"); } });
  createSignInRecovery(browser).start(recovery);
  const page = createSignInRecovery(browser);
  assert.equal(page.finish(recovery, "alice"), returnTo);
  assert.equal(page.verifying(returnTo, "alice"), true);
  page.clear();
  assert.equal(page.verifying(returnTo, "alice"), false);
});
