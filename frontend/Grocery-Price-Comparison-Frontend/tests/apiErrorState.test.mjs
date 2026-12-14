import assert from "node:assert/strict";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { createServer } from "vite";

// Load the project's JSX directly without starting an HTTP listener.
const server = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)),
  configFile: false,
  envDir: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => server.close());

const { default: ApiErrorState } = await server.ssrLoadModule("/src/shared/ui/ApiErrorState.jsx");
const render = (props) => renderToStaticMarkup(createElement(ApiErrorState, props));

test("retryable errors announce a safe message and only offer an explicit retry", () => {
  for (const [error, copy] of [
    [{ status: 503, message: "private details" }, /Something went wrong/],
    [new TypeError("private details"), /connect to the server/],
    [new DOMException("private details", "TimeoutError"), /request took too long/],
  ]) {
    const html = render({ error, onRetry: assert.fail });
    assert.match(html, /role="alert"/);
    assert.match(html, copy);
    assert.match(html, /<button type="button"[^>]*>.*Retry/);
    assert.doesNotMatch(html, /private details|<h1/);
    assert.doesNotMatch(render({ error }), /<button/);
  }
});

test("pending retries are disabled and announced as busy", () => {
  const html = render({ error: { status: 500 }, onRetry: assert.fail, isRetrying: true });
  assert.match(html, /<button [^>]* disabled=""/);
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /Retrying…/);
});

test("permission and authentication failures select the appropriate action", () => {
  const actions = { onRetry: assert.fail, onBack: assert.fail, onSignIn: assert.fail };
  const forbidden = render({ error: { status: 403 }, ...actions });
  assert.match(forbidden, /Access denied.*Go back/);
  assert.doesNotMatch(forbidden, /Retry|Sign in/);
  for (const error of [{ status: 401 }, { error: "login_required" }]) {
    const html = render({ error, ...actions });
    assert.match(html, /<button [^>]*>Sign in<\/button>/);
    assert.doesNotMatch(html, /Retry|Go back/);
  }
});

test("feature messages are preserved and cancelled requests stay silent", () => {
  const message = "This saved basket is unavailable.";
  const html = render({ error: { status: 404 }, message, onRetry: assert.fail });
  assert.ok(html.includes(message));
  assert.doesNotMatch(html, /Retry/);
  assert.equal(render({ error: new DOMException("Cancelled", "AbortError") }), "");
  assert.equal(render({ error: null }), "");
});

test("the verification page offers sign-out and home without another sign-in or retry", async () => {
  const { AccountVerificationError } = await server.ssrLoadModule("/src/features/account/AccountAccess.jsx");
  const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(AccountVerificationError)));
  assert.match(html, /<h1[^>]*>.*verify your account<\/h1>/);
  assert.match(html, /Sign out<\/button>/);
  assert.match(html, /<a [^>]*href="\/"[^>]*>Go home<\/a>/);
  assert.doesNotMatch(html, /Retry|Sign in/);
});
