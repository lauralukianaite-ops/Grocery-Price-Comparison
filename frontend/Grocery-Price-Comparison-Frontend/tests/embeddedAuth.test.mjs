import { strict as assert } from "node:assert";
import { test } from "node:test";
import { requestPasswordReset, signInWithPassword } from "../src/features/account/embeddedAuth.js";

const authorizationUrl = new URL("https://tenant.example.test/authorize");
authorizationUrl.search = new URLSearchParams({
  response_type: "code",
  redirect_uri: "http://localhost:5173",
  scope: "openid profile email",
  audience: "https://api.example.test",
  state: "transaction-state",
  nonce: "transaction-nonce",
  code_challenge: "transaction-challenge",
  code_challenge_method: "S256",
});

test("embedded sign-in resumes the existing PKCE transaction", async () => {
  const returnTo = "/account/saved-baskets/42?from=account#result";
  let continued = false;
  const client = {
    login({ onRedirecting, ...options }) {
      assert.deepEqual(options, {
        email: "account@example.test",
        password: "password-for-test",
        realm: "Username-Password-Authentication",
        responseType: "code",
        redirectUri: "http://localhost:5173",
        scope: "openid profile email",
        audience: "https://api.example.test",
        state: "transaction-state",
        nonce: "transaction-nonce",
        codeChallenge: "transaction-challenge",
        codeChallengeMethod: "S256",
      });
      onRedirecting(() => { continued = true; });
    },
  };

  await signInWithPassword({
    client,
    loginWithRedirect({ openUrl, ...options }) {
      assert.deepEqual(options, { appState: { returnTo } });
      return openUrl(authorizationUrl);
    },
    returnTo,
    email: "account@example.test",
    password: "password-for-test",
  });
  assert.equal(continued, true);
});

test("embedded sign-in rejects a transaction without an S256 challenge", async () => {
  const malformedUrl = new URL(authorizationUrl);
  malformedUrl.searchParams.delete("code_challenge");

  await assert.rejects(async () => signInWithPassword({
    client: { login() { assert.fail("Credentials must only be sent for a valid PKCE transaction"); } },
    loginWithRedirect: ({ openUrl }) => openUrl(malformedUrl),
    returnTo: "/account",
    email: "account@example.test",
    password: "password-for-test",
  }), /with PKCE/);
});

test("an Auth0 credential error is returned to the sign-in form", async () => {
  const failure = new Error("Sample rejection");
  await assert.rejects(signInWithPassword({
    client: { login(_, reject) { reject(failure); } },
    loginWithRedirect: ({ openUrl }) => openUrl(authorizationUrl),
    returnTo: "/account",
    email: "account@example.test",
    password: "password-for-test",
  }), (error) => error === failure);
});

test("requesting a reset sends only the email and configured database connection", async () => {
  await requestPasswordReset({
    changePassword(options, complete) {
      assert.deepEqual(options, {
        email: "account@example.test",
        connection: "Username-Password-Authentication",
      });
      complete();
    },
  }, "account@example.test");
});
