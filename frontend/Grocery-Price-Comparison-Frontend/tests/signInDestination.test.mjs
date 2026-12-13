import assert from "node:assert/strict";
import test from "node:test";
import { getSignInDestination } from "../src/features/account/signInDestination.js";

const origin = "http://localhost:5173";

test("sign-in destinations preserve the saved basket URL, including its query and fragment", () => {
  const list = "/account/saved-baskets";
  const basket = "/account/saved-baskets/42?from=account#result";
  assert.equal(getSignInDestination(list, origin), list);
  assert.equal(getSignInDestination(basket, origin), basket);
  assert.equal(getSignInDestination(origin + basket, origin), basket);
});

test("sign-in destinations reject external origins and paths that could be interpreted as external", () => {
  for (const value of [
    "https://example.test/account/saved-baskets/42",
    "http://localhost:3000/account/saved-baskets/42",
    "//example.test/account",
    "/\\example.test/account",
    "/account/..//example.test/account",
    "javascript:void(0)",
    "blob:http://localhost:5173/example",
  ]) {
    assert.equal(getSignInDestination(value, origin), "/account");
  }
});

test("missing, malformed, or recursive destinations fall back safely", () => {
  assert.equal(getSignInDestination(undefined, origin), "/account");
  assert.equal(getSignInDestination({}, origin), "/account");
  assert.equal(getSignInDestination("/account/%GG", origin), "/account");
  assert.equal(getSignInDestination("/SIGN-IN/?again=true", origin), "/account");
  assert.equal(getSignInDestination("/%73ign-in", origin), "/account");
  assert.equal(getSignInDestination("https://example.test/", origin, "/"), "/");
});
