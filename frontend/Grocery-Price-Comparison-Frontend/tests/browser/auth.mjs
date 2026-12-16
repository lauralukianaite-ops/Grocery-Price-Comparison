// Run with node --test tests/browser/auth.mjs and an existing Playwright installation.
// PLAYWRIGHT_MODULE can point to the Playwright index.mjs bundled with the scraper.
// Set PLAYWRIGHT_CHANNEL=chrome to use installed Chrome instead of bundled Chromium.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";

const origin = "https://app.example.test";
const expired = "Your session has expired. Sign in again to continue.";
const credentialsRejected = "This email may not be registered, or the password may be incorrect.";
const saved = "/account/saved-baskets?from=account#result";
const mock = fileURLToPath(new URL("./auth0.mjs", import.meta.url));
let mockAssets, realAssets;
let browser;

async function buildAssets(alias) {
  const bundle = await build({
    root: fileURLToPath(new URL("../../", import.meta.url)),
    envDir: false,
    logLevel: "error",
    resolve: { alias },
    define: {
      "import.meta.env.VITE_AUTH0_DOMAIN": JSON.stringify("tenant.example.test"),
      "import.meta.env.VITE_AUTH0_CLIENT_ID": JSON.stringify("test"),
      "import.meta.env.VITE_AUTH0_AUDIENCE": JSON.stringify("test"),
      "import.meta.env.VITE_PRODUCTION_API_URL": JSON.stringify(origin + "/api"),
    },
    build: { write: false },
  });
  return new Map(bundle.output.map((asset) => ["/" + asset.fileName, asset]));
}

before(async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
  mockAssets = await buildAssets({ "@auth0/auth0-react": mock });
  realAssets = await buildAssets({});
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
});
after(() => browser?.close());

async function open(t, path, responses, init, assets = mockAssets) {
  const page = await browser.newPage();
  const calls = [];
  const authRequests = [];
  const errors = [];
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });

  // Serve the production bundle and API in memory. No request leaves the browser.
  await page.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === "https://tenant.example.test") {
      const headers = { "access-control-allow-origin": origin, "access-control-allow-credentials": "true" };
      if (request.method() === "OPTIONS") {
        return route.fulfill({ status: 204, headers: { ...headers, "access-control-allow-headers": "auth0-client, content-type" } });
      }
      if (url.pathname === "/authorize" && url.searchParams.get("login_ticket") === "mock-ticket") {
        return route.fulfill({ status: 302, headers: { location: origin + "/?code=test&state=s" } });
      }
      if (request.method() !== "POST") return route.abort();
      authRequests.push({ path: url.pathname, body: request.postDataJSON() });
      const response = responses[url.pathname] ?? { status: 403, json: { error: "invalid_grant" } };
      return route.fulfill({ headers, ...response });
    }
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith("/api/")) {
      const key = request.method() + " " + url.pathname.slice(4);
      calls.push(key);
      const response = responses[key] ?? [];
      if (response === "network") return route.abort();
      if (typeof response === "number") return route.fulfill({ status: response, body: "" });
      return route.fulfill({ json: response });
    }
    const asset = assets.get(request.isNavigationRequest() ? "/index.html" : url.pathname);
    if (!asset) return route.abort();
    const type = asset.fileName.split(".").pop();
    const contentType = { html: "text/html", js: "text/javascript", css: "text/css" }[type];
    return route.fulfill({ contentType, body: asset.code ?? Buffer.from(asset.source) });
  });
  if (init) await page.addInitScript(init, origin);
  await page.goto(origin + path);
  return {
    page,
    authRequests,
    count: (key) => calls.filter((call) => call === key).length,
    button: (name) => page.getByRole("button", { name, exact: true }),
    see: (text) => page.getByText(text, { exact: true }).waitFor(),
  };
}

// Use both real SDKs for redirect lifecycle tests. Only the HTTP responses are simulated.
async function openSignup(t) {
  const view = await open(t, "/sign-in", {
    "/dbconnections/signup": { json: { _id: "created" } },
    "/co/authenticate": { json: { login_ticket: "mock-ticket", co_id: "id", co_verifier: "verifier" } },
  }, undefined, realAssets);
  await view.button("Create an account").click();
  await view.page.getByLabel("Email address").fill("new@example.test");
  await view.page.getByLabel("Password", { exact: true }).fill("New-Password!42");
  await view.page.getByLabel("Confirm password").fill("New-Password!42");
  return view;
}

for (const path of ["/dbconnections/signup", "/co/authenticate"]) {
  test("leaving the form during " + path + " cancels the rest of the login", async (t) => {
    const { page, button, authRequests } = await openSignup(t);
    const release = Promise.withResolvers();
    const url = "https://tenant.example.test" + path;
    await page.route(url, async (route) => {
      await release.promise;
      await route.fallback();
    });
    const started = page.waitForRequest(url);
    await button("Create account").click();
    await started;
    await page.getByRole("link", { name: "Back to products" }).click();
    await page.waitForURL(origin + "/products");
    const finished = page.waitForResponse(url);
    release.resolve();
    await (await finished).finished();
    await page.waitForLoadState("networkidle");
    assert.equal(page.url(), origin + "/products");
    assert.equal(authRequests.at(-1).path, path);
    assert.equal(await page.evaluate(() => sessionStorage.getItem("pricebasket.sign-in")), null);
  });
}

for (const result of ["error=access_denied", "code=failed-exchange"]) {
  test("signup survives an automatic sign-in callback failure with " + result, async (t) => {
    const { page, button, authRequests } = await openSignup(t);
    await page.route("https://tenant.example.test/authorize?*", (route) => {
      const state = new URL(route.request().url()).searchParams.get("state");
      return route.fulfill({ status: 302, headers: { location: origin + "/?" + result + "&state=" + encodeURIComponent(state) } });
    });
    await button("Create account").click();
    await page.getByRole("status").filter({ hasText: "Account created. Automatic sign-in failed." }).waitFor();
    assert.equal(page.url(), origin + "/sign-in");
    assert.equal(await page.getByLabel("Email address").inputValue(), "new@example.test");
    assert.equal(await page.getByLabel("Password", { exact: true }).inputValue(), "");
    assert.equal(await page.getByRole("alert").count(), 0);
    assert.equal(await button("Sign in").isEnabled(), true);
    assert.equal(authRequests.filter(({ path }) => path === "/dbconnections/signup").length, 1);
    assert.equal(await page.evaluate(() => sessionStorage.getItem("pricebasket.sign-in")), null);
    await page.reload();
    await button("Sign in").waitFor();
    assert.equal(await page.getByText(/Account created/).count(), 0);
  });
}

for (const action of ["Create account", "Continue with Google"]) {
  test(action + " keeps the form locked through redirect and unlocks on page restoration", async (t) => {
    const { page, button } = await openSignup(t);
    // Keep the outgoing document alive so we can inspect it after the SDK resolves.
    const authorize = "https://tenant.example.test/authorize?*";
    await page.route(authorize, (route) => route.fulfill({ status: 204 }));
    const response = page.waitForResponse(authorize);
    await button(action).click();
    await response;
    const email = page.getByLabel("Email address");
    const submit = action === "Create account" ? "Sign in" : "Create account";
    assert.equal(await email.isDisabled(), true);
    assert.equal(await button(submit).isDisabled(), true);
    assert.equal(await button("Continue with Google").isDisabled(), true);
    assert.equal(await button(action === "Create account" ? "Create an account" : "Sign in").isDisabled(), true);
    await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    });
    assert.equal(await email.isEnabled(), true);
    assert.equal(await button(submit).isEnabled(), true);
    assert.equal(await button("Continue with Google").isEnabled(), true);
    assert.equal(await page.evaluate(() => sessionStorage.getItem("pricebasket.sign-in")), null);
  });
}

test("signup updates the password rules while typing and prevents invalid submissions", async (t) => {
  const { page, button, see, authRequests } = await open(t, saved, { "GET /saved-baskets": 401 });
  await see(expired);
  const requirements = page.locator("#password-requirements");
  assert.equal(await requirements.count(), 0);
  await button("Create an account").click();
  await see("At least 15 characters");
  await see("Optional password tips");
  await see("At least one uppercase letter");
  await see("At least one lowercase letter");
  await see("At least one number");
  await see("At least one special character (e.g. ! @ #)");
  assert.doesNotMatch(await requirements.innerText(), /bytes|72/i);
  await see("Passwords must match");
  await page.getByLabel("Email address").fill("new@example.test");
  const password = page.getByLabel("Password", { exact: true });
  const confirm = page.getByLabel("Confirm password");
  const met = requirements.getByText("Met", { exact: true });
  await password.fill("Žą ");
  assert.equal(await met.count(), 2);
  await password.fill("Žą 2");
  assert.equal(await met.count(), 3);
  await password.fill("Žą 2!");
  assert.equal(await met.count(), 4);
  const short = "a".repeat(14);
  await password.fill(short);
  await confirm.fill(short);
  await see("Passwords match");
  await see("1 more");
  assert.equal(await met.count(), 1);
  await button("Create account").click();
  assert.equal(await password.getAttribute("aria-invalid"), "true");
  assert.equal(await password.inputValue(), short);
  await password.press("b");
  await see("15 typed");
  await see("Passwords do not match");
  assert.equal(await met.count(), 2);
  const limit = "ę".repeat(36);
  await password.fill(limit);
  assert.equal(await met.count(), 2);
  await password.fill(limit + "x");
  await confirm.fill(limit + "x");
  await see("This password is too long. Shorten it to continue.");
  assert.doesNotMatch(await requirements.innerText(), /bytes|72/i);
  await see("Passwords match");
  assert.equal(await password.getAttribute("aria-invalid"), "true");
  await button("Create account").click();
  assert.deepEqual(authRequests, []);
  await password.fill(limit);
  await confirm.fill(limit);
  assert.equal(await met.count(), 2);
  assert.equal(await requirements.getByText(/too long/).count(), 0);
  await button("Create account").click();
  await page.getByRole("alert").waitFor();
  assert.equal(authRequests.length, 1);
  assert.equal(authRequests[0].body.password, limit);
  await see("Passwords must match");
  await button("Sign in").click();
  assert.equal(await requirements.count(), 0);
});

test("signup validates confirmation locally and signs in with the same database connection", async (t) => {
  const { page, button, see, authRequests } = await open(t, saved, {
    "/dbconnections/signup": { json: { _id: "created" } },
    "/co/authenticate": { json: { login_ticket: "mock-ticket", co_id: "id", co_verifier: "verifier" } },
  }, (appOrigin) => {
    if (location.origin === appOrigin && !location.search.includes("code=")) sessionStorage.setItem("mock.signedOut", "true");
  });
  const email = "new@example.test";
  const password = " Test-password!42 ";
  const field = page.getByLabel("Password", { exact: true });
  await page.getByLabel("Email address").fill(email);
  await field.fill("old-password");
  await button("Create an account").click();
  await see("Create your account");
  assert.equal(page.url(), origin + "/sign-in");
  assert.equal(await field.inputValue(), "");
  assert.equal(await field.getAttribute("autocomplete"), "new-password");
  assert.equal(await button("Reset password").count(), 0);
  await field.fill(password);
  await page.getByLabel("Confirm password").fill("mismatch");
  await button("Create account").click();
  await see("Passwords do not match");
  assert.deepEqual(authRequests, []);
  await page.getByLabel("Confirm password").fill(password);
  await button("Create account").click();
  await see("No saved baskets yet");
  assert.equal(page.url(), origin + saved);
  assert.deepEqual(authRequests.map(({ path }) => path), ["/dbconnections/signup", "/co/authenticate"]);
  assert.deepEqual(authRequests[0].body, { client_id: "test", connection: "Username-Password-Authentication", email, password });
  assert.equal(authRequests[1].body.realm, authRequests[0].body.connection);
  assert.equal(authRequests[1].body.username, email);
  assert.equal(authRequests[1].body.password, password);
});

test("switching back to sign-in retains the email and clears both new password fields", async (t) => {
  const { page, button, see, authRequests } = await open(t, saved, { "GET /saved-baskets": 401 });
  await see(expired);
  await page.setViewportSize({ width: 360, height: 740 });
  await button("Create an account").click();
  const password = page.getByLabel("Password", { exact: true });
  const confirm = page.getByLabel("Confirm password");
  await page.getByLabel("Email address").fill("new@example.test");
  await password.fill("new-password");
  await confirm.fill("new-password");
  await button("Show password").click();
  assert.equal(await confirm.getAttribute("type"), "text");
  await button("Sign in").click();
  await see(expired);
  assert.equal(await password.getAttribute("type"), "password");
  assert.equal(await password.getAttribute("autocomplete"), "current-password");
  assert.equal(await password.inputValue(), "");
  assert.equal(await page.getByLabel("Email address").inputValue(), "new@example.test");
  await button("Create an account").click();
  assert.equal(await confirm.inputValue(), "");
  assert.deepEqual(authRequests, []);
});

test("signup errors stay local and a failed login after creation offers sign-in instead of resubmission", async (t) => {
  const responses = {
    "GET /saved-baskets": 401,
    "/dbconnections/signup": { status: 400, json: { code: "invalid_password", description: "private details" } },
  };
  const { page, button, see, authRequests } = await open(t, saved, responses);
  await see(expired);
  await button("Create an account").click();
  await page.getByLabel("Email address").fill("new@example.test");
  const password = page.getByLabel("Password", { exact: true });
  const confirm = page.getByLabel("Confirm password");
  await password.fill("a rejected passphrase");
  await confirm.fill("a rejected passphrase");
  await button("Create account").click();
  await page.getByRole("alert").filter({ hasText: "This password was declined" }).waitFor();
  assert.equal(await page.getByText("private details").count(), 0);
  assert.equal(await button("Continue on Auth0").count(), 0);
  assert.equal(await password.inputValue(), "");
  assert.equal(await confirm.inputValue(), "");
  assert.equal(authRequests.length, 1);
  responses["/dbconnections/signup"] = { json: { _id: "created" } };
  await password.fill("New-Password!42");
  await confirm.fill("New-Password!42");
  await button("Create account").click();
  await page.getByRole("status").filter({ hasText: "Account created. Automatic sign-in failed." }).waitFor();
  assert.equal(await page.getByLabel("Email address").inputValue(), "new@example.test");
  assert.equal(await password.inputValue(), "");
  assert.equal(await confirm.count(), 0);
  assert.equal(await button("Reset password").count(), 1);
  assert.equal(authRequests.length, 3);
});

test("a rejected email sign-in offers signup with the email retained and the password cleared", async (t) => {
  const { page, see, button, authRequests } = await open(t, "/sign-in", {
    "/co/authenticate": { status: 403, json: { error: "access_denied", error_description: "Wrong email or password." } },
  }, (appOrigin) => {
    if (location.origin === appOrigin) sessionStorage.setItem("mock.signedOut", "true");
  });
  const email = page.getByLabel("Email address");
  const password = page.getByLabel("Password", { exact: true });
  await email.fill("new@example.test");
  await password.fill("not-the-password");
  await button("Sign in").click();
  await see(credentialsRejected);
  assert.equal(await page.getByText(/auth0/i).count(), 0);
  assert.equal(await page.getByText("New to Pricebasket?").count(), 0);
  await button("Create an account").click();
  await see("Create your account");
  assert.equal(await email.inputValue(), "new@example.test");
  assert.equal(await password.inputValue(), "");
  assert.equal(await page.getByRole("alert").count(), 0);
  assert.deepEqual(authRequests.map(({ path }) => path), ["/co/authenticate"]);
});

test("email and reset failures offer a retry without directing users to Auth0", async (t) => {
  const { page, see, button } = await open(t, saved, {
    "GET /saved-baskets": 401,
    "/co/authenticate": { status: 503, json: { error: "server_error" } },
    "/dbconnections/change_password": { status: 503, json: { error: "server_error" } },
  });
  await see(expired);
  await page.getByLabel("Email address").fill("user@example.test");
  await page.getByLabel("Password", { exact: true }).fill("test-password");
  await button("Sign in").click();
  await see("Could not sign in with email. Please try again.");
  assert.equal(await page.getByText(/auth0/i).count(), 0);
  await button("Reset password").click();
  await see("Could not request a reset link. Please try again.");
  assert.equal(await page.getByText(/auth0/i).count(), 0);
});

test("a password rejection stays on the form and a second 401 stops at the original URL", async (t) => {
  const { page, see, button, count } = await open(t, saved, { "GET /saved-baskets": 401 });
  await see(expired);
  await page.getByLabel("Email address").fill("user@example.test");
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("wrong-password");
  await button("Sign in").click();
  await see(credentialsRejected);
  assert.equal(page.url(), origin + "/sign-in");
  assert.equal(await password.inputValue(), "");
  assert.equal(count("GET /saved-baskets"), 1);

  await button("Continue with Google").click();
  await see("We couldn't verify your account");
  assert.equal(page.url(), origin + saved);
  assert.equal(count("GET /saved-baskets"), 2);
  assert.equal(await button("Retry").count(), 0);
  assert.equal(await button("Sign in").count(), 0);
});

test("a successful read after login allows recovery from a later session expiry", async (t) => {
  const responses = { "GET /saved-baskets": 401 };
  const { page, see, button, count } = await open(t, saved, responses);
  await see(expired);
  responses["GET /saved-baskets"] = [];
  await button("Continue with Google").click();
  await see("No saved baskets yet");
  assert.equal(page.url(), origin + saved);

  responses["GET /saved-baskets"] = 401;
  await page.reload();
  await see(expired);
  assert.equal(count("GET /saved-baskets"), 3);
});

test("403 leaves the user on the protected page without a retry", async (t) => {
  const { page, see, button } = await open(t, saved, { "GET /saved-baskets": 403 });
  await see("Access denied");
  assert.equal(page.url(), origin + saved);
  assert.equal(await button("Retry").count(), 0);
});

for (const failure of [503, "network"]) {
  test(failure + " failure retries a protected read only on request", async (t) => {
    const responses = { "GET /saved-baskets": failure };
    const { button, count, see } = await open(t, saved, responses);
    await button("Retry").waitFor();
    assert.equal(count("GET /saved-baskets"), 1);
    responses["GET /saved-baskets"] = [];
    await button("Retry").click();
    await see("No saved baskets yet");
    assert.equal(count("GET /saved-baskets"), 2);
  });
}

test("an optional 401 keeps the public basket open until the user chooses sign-in", async (t) => {
  const { page, button, see, count } = await open(t, "/basket", { "GET /users/me/settings": 401 }, (appOrigin) => {
    if (window !== window.top || location.origin !== appOrigin) return;
    localStorage.setItem("pricebasket-basket", JSON.stringify({
      version: 3,
      state: { items: [{ productId: "11", quantity: 1 }], excludedProductIds: [], strictness: "normal" },
    }));
  });
  await button("Sign in").waitFor();
  assert.equal(count("GET /users/me/settings"), 1);
  assert.equal(page.url(), origin + "/basket");
  await button("Sign in").click();
  await see(expired);
  assert.equal(page.url(), origin + "/sign-in");
});

test("re-authentication returns to the shared basket without replaying the save", async (t) => {
  const id = "c17471b8-9dfe-4abb-9783-f86c02f191c0";
  const path = "/basket/" + id + "?from=share#result";
  const { page, button, see, count } = await open(t, path, {
    ["GET /baskets/" + id]: { id, rows: [], grandTotal: 8, groceriesTotal: 8, storeName: "Store A" },
    "POST /saved-baskets": 401,
  });
  await button("Save basket").click();
  await page.getByLabel("Basket name").fill("Weekly");
  await page.getByRole("dialog").getByRole("button", { name: "Save basket" }).click();
  await see(expired);
  await button("Continue with Google").click();
  await button("Save basket").waitFor();
  assert.equal(page.url(), origin + path);
  assert.equal(count("POST /saved-baskets"), 1);
  assert.equal(await page.getByRole("dialog").count(), 0);
});
