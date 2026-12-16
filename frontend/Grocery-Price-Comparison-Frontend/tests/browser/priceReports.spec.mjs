import { expect, test as base } from "@playwright/test";
import { basketId, buildTestApp, mockApi, origin } from "./priceReportApp.mjs";

let serveApp;
const test = base.extend({
  shop: async ({ page }, use) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", serveApp);
    const api = await mockApi(page);
    const dialog = page.getByRole("dialog", { name: "Price reports" });
    const button = (name) => page.getByRole("button", { name });
    const close = async () => {
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    };
    const signIn = () => page.addInitScript((appOrigin) => {
      if (window === window.top && location.origin === appOrigin) sessionStorage.setItem("signed-in", "yes");
    }, origin);
    await use({ api, dialog, button, close, signIn });
    expect(errors).toEqual([]);
  },
});

test.use({ baseURL: origin, channel: process.env.PLAYWRIGHT_CHANNEL, reducedMotion: "reduce" });
test.beforeAll(async () => {
  serveApp = await buildTestApp();
});

test("catalog filters, product offers and similar items load only the opened offer's public history", async ({ page, shop }) => {
  const { api, dialog, button, close } = shop;
  await page.goto("/products");
  const best = button(/3 price reports for Whole milk at Rimi/);
  const empty = button(/0 price reports for Whole milk at Maxima/);
  await expect(best).toBeVisible();
  await expect(page.getByText("False discount at Rimi")).toBeVisible();
  const filter = page.getByRole("checkbox", { name: "Maxima" });
  await filter.click();
  await expect(filter).toBeChecked();
  await expect(empty).toBeVisible();
  expect(api.reads).toEqual([]);
  await empty.press("Enter");
  await expect(dialog.getByText(/No one has reported/)).toBeVisible();
  await expect(dialog.getByRole("link", { name: /Sign in to report/ })).toBeVisible();
  await expect(dialog.getByRole("textbox")).toHaveCount(0);
  await close();
  await expect(empty).toBeFocused();
  await expect(page).toHaveURL(/\/products(\?|$)/);
  await expect(page.getByRole("link", { name: "Basket with 0 items" })).toBeVisible();
  await filter.click();
  await expect(filter).not.toBeChecked();
  await expect(best).toBeVisible();
  await page.getByRole("link", { name: "View Whole milk" }).click();
  await expect(empty).toBeVisible();
  await best.click();
  await expect(dialog.locator("tbody tr")).toHaveCount(3);
  await expect(dialog.locator("time").first()).toContainText("12:52");
  await close();
  await button(/1 price report for Rye bread at Maxima/).click();
  await expect(dialog.locator("tbody tr")).toHaveCount(1);
  expect(api.reads).toEqual([
    { pathname: "/api/items/12/stores/1/price-reports", authorization: undefined },
    { pathname: "/api/items/12/stores/2/price-reports", authorization: undefined },
    { pathname: "/api/items/18/stores/1/price-reports", authorization: undefined },
  ]);
  expect(api.posts).toHaveLength(0);
});

test("a retired product link shows no offers and makes no history request", async ({ page, shop }) => {
  const historyRequests = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith("/price-history")) historyRequests.push(request.url());
  });
  await page.goto("/products/sample-whole-milk");
  await expect(page.getByRole("heading", { name: "Product not found" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Store prices" })).toHaveCount(0);
  expect(historyRequests).toEqual([]);
  expect(shop.api.reads).toEqual([]);
});

test("a retired basket entry stays removable without blocking catalog lookups", async ({ page, shop }) => {
  await page.addInitScript((appOrigin) => {
    if (window !== window.top || location.origin !== appOrigin) return;
    localStorage.setItem("pricebasket-basket", JSON.stringify({
      version: 3,
      state: { items: [{ productId: "retired", quantity: 1 }, { productId: "12", quantity: 2 }] },
    }));
  }, origin);
  const lookups = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/items" && url.searchParams.has("ids")) lookups.push(url.searchParams.get("ids"));
  });
  await page.goto("/basket");
  const basket = page.getByRole("region", { name: "Basket products" });
  const product = basket.getByRole("link", { name: "View Whole milk" });
  await expect(product).toBeVisible();
  const remove = shop.button("Remove unavailable product retired from basket");
  await remove.click();
  await expect(remove).toHaveCount(0);
  await expect(product).toBeVisible();
  expect(lookups).toEqual(["12"]);
});

test("mobile submission validates cents and retries only history after a successful POST", async ({ page, shop }) => {
  const { api, dialog, button, close, signIn } = shop;
  await signIn();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/products");
  await button(/3 price reports for Whole milk at Rimi/).click();
  await expect(dialog.locator("tbody tr")).toHaveCount(3);
  await expect(dialog.getByText(/1,29/)).toBeVisible();
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  const price = dialog.getByLabel(/Price you saw/);
  await price.fill("1.234");
  await button("Submit report").click();
  await expect(price).toHaveAttribute("aria-invalid", "true");
  expect(api.posts).toHaveLength(0);
  api.failHistory = true;
  await price.fill("1,65");
  await button("Submit report").click();
  await expect(dialog.getByText("Your price report was submitted.")).toBeVisible();
  await expect(dialog.getByText("Could not load price reports.")).toBeVisible();
  api.failHistory = false;
  await dialog.getByRole("button", { name: "Retry" }).click();
  await expect(dialog.locator("tbody tr")).toHaveCount(4);
  await expect(dialog.locator("tbody tr").first()).toContainText("1,65");
  expect(api.posts).toEqual([{
    pathname: "/api/items/12/price-reports", body: { storeId: 2, reportedPrice: 1.65 }, authorization: "Bearer test-token",
  }]);
  await close();
  const updated = button(/4 price reports for Whole milk at Rimi/);
  await expect(updated).toBeVisible();
  await page.getByRole("link", { name: "View Whole milk" }).click();
  await expect(updated).toBeVisible();
  await page.reload();
  await expect(updated).toBeVisible();
  await expect(button(/0 price reports for Whole milk at Maxima/)).toBeVisible();
});

test("closing after success lets the pending count refresh finish", async ({ page, shop }) => {
  const { api, dialog, button, close, signIn } = shop;
  await signIn();
  await page.goto("/products");
  await button(/3 price reports for Whole milk at Rimi/).click();
  await expect(dialog.locator("tbody tr")).toHaveCount(3);

  const pending = Promise.withResolvers();
  await page.route("**/stores/2/price-reports", async (route) => {
    await pending.promise;
    await route.fallback();
  }, { times: 1 });
  try {
    await dialog.getByRole("textbox").fill("1.42");
    await button("Submit report").click();
    await expect(dialog.getByText("Your price report was submitted.")).toBeVisible();
    await expect(dialog.getByText(/Loading price reports/)).toBeVisible();
    await close();
  } finally {
    pending.resolve();
  }
  await expect(button(/4 price reports for Whole milk at Rimi/)).toBeVisible();
  expect(api.posts).toHaveLength(1);
  expect(api.reads).toHaveLength(2);
});

test("reports submitted from product details survive reload for each store without an extra history entry", async ({ page, shop }) => {
  const { api, dialog, button, close, signIn } = shop;
  await signIn();
  await page.goto("/products");
  await page.getByRole("link", { name: "View Whole milk" }).click();
  await expect(page).toHaveURL("/products/12");

  for (const [offer, price, count] of [
    [/0 price reports for Whole milk at Maxima/, "1.55", 1],
    [/3 price reports for Whole milk at Rimi/, "1.38", 4],
  ]) {
    await button(offer).click();
    await expect(dialog.locator("tbody tr")).toHaveCount(count - 1);
    await dialog.getByRole("textbox").fill(price);
    await button("Submit report").click();
    await expect(dialog.getByText("Your price report was submitted.")).toBeVisible();
    await expect(dialog.locator("tbody tr")).toHaveCount(count);
    await close();
  }
  const maxima = button(/1 price report for Whole milk at Maxima/);
  const rimi = button(/4 price reports for Whole milk at Rimi/);
  await expect(maxima).toBeVisible();
  await expect(rimi).toBeVisible();
  const reads = api.reads.length;
  await page.reload();
  await expect(maxima).toBeVisible();
  await expect(rimi).toBeVisible();
  expect(api.reads).toHaveLength(reads);
  expect(api.posts).toHaveLength(2);
  await page.goBack();
  await expect(page).toHaveURL("/products");
});

test("a daily duplicate refreshes history once and blocks a second submission", async ({ page, shop }) => {
  const { api, dialog, button, signIn } = shop;
  await signIn();
  api.postStatus = 409;
  await page.goto("/products/12");
  await button(/3 price reports for Whole milk at Rimi/).click();
  await expect(dialog.locator("tbody tr")).toHaveCount(3);
  await dialog.getByRole("textbox").fill("1.75");
  await button("Submit report").click();
  await expect(dialog.getByText(/already reported/)).toBeVisible();
  await expect(button("Submit report")).toHaveCount(0);
  await expect.poll(() => api.reads.length).toBe(2);
  await expect(dialog.locator("tbody tr")).toHaveCount(3);
  expect(api.posts).toHaveLength(1);
});

test("an expired session offers sign-in without replaying the POST", async ({ page, shop }) => {
  const { api, dialog, button, signIn } = shop;
  await signIn();
  api.postStatus = 401;
  await page.goto("/products/12");
  await button(/0 price reports for Whole milk at Maxima/).click();
  await dialog.getByRole("textbox").fill("1.52");
  await button("Submit report").click();
  await expect(dialog.getByRole("alert")).toContainText("session has expired");
  await button("Sign in again").click();
  await expect(page).toHaveURL("/products/12?priceReport=12%3A1");
  await expect(dialog.getByRole("textbox")).toHaveValue("");
  await expect(dialog.getByText("Maxima")).toBeVisible();
  expect(api.posts).toHaveLength(1);
});

async function calculateBasket(page, button) {
  await page.goto("/products");
  const card = page.locator('[data-slot="card"]').filter({ has: page.getByRole("link", { name: "View Whole milk" }) });
  await card.getByRole("button", { name: /Increase/ }).click();
  await card.getByRole("button", { name: "Add to basket" }).click();
  await page.getByRole("link", { name: "Basket with 2 items" }).click();
  await button("Calculate cheapest basket").click();
  await expect(button(/3 price reports for Whole milk at Rimi/)).toBeVisible();
}

test("sign-in returns to the alternative product on the shared basket and preserves totals", async ({ page, shop }) => {
  const { api, dialog, button, close } = shop;
  await calculateBasket(page, button);
  await button(/^Maxima/).click();
  await button(/0 price reports for Organic milk at Maxima/).click();
  await expect(dialog.getByText(/No one has reported/)).toBeVisible();
  await dialog.getByRole("link", { name: /Sign in to report/ }).click();
  await button("Continue with Google").click();
  await expect(page).toHaveURL(`/basket/${basketId}?priceReport=34%3A1`);
  await expect(dialog.getByText("Organic milk")).toBeVisible();
  await expect(dialog.getByText("Basket price")).toBeVisible();
  await expect(dialog.getByText(/1,59/)).toBeVisible();
  await dialog.getByRole("textbox").fill("1.99");
  await button("Submit report").click();
  await expect(dialog.getByText("Your price report was submitted.")).toBeVisible();
  await expect(dialog.locator("tbody tr")).toHaveCount(1);
  await close();
  await expect(page).toHaveURL(`/basket/${basketId}`);
  const updated = button(/1 price report for Organic milk at Maxima/);
  await expect(updated).toBeVisible();
  await expect(page.getByRole("listitem").filter({ has: updated })).toContainText("3,18");
  expect(api.reads.map((read) => read.pathname)).toEqual(Array(3).fill("/api/items/34/stores/1/price-reports"));
  expect(api.posts).toEqual([{
    pathname: "/api/items/34/price-reports", body: { storeId: 1, reportedPrice: 1.99 }, authorization: "Bearer test-token",
  }]);
  expect(api.calculations).toHaveLength(1);
  await button(/^Rimi/).click();
  await expect(button(/3 price reports for Whole milk at Rimi/)).toBeVisible();
});

test("exclusion replaces the report target and a saved basket retains its own matched product", async ({ page, shop }) => {
  const { api, dialog, button, close, signIn } = shop;
  await signIn();
  await calculateBasket(page, button);
  await button(/Exclude and recalculate without Whole milk/).click();
  await button(/0 price reports for Organic milk at Maxima/).click();
  await expect(dialog.getByText(/No one has reported/)).toBeVisible();
  await close();
  expect(api.calculations[1].bannedIds).toEqual([12]);
  await page.goto("/account/saved-baskets/7");
  await button(/3 price reports for Whole milk at Rimi/).click();
  await expect(dialog.getByText("Basket price")).toBeVisible();
  await expect(dialog.getByText(/1,29/)).toBeVisible();
  await expect(dialog.locator("tbody tr")).toHaveCount(3);
  expect(api.reads.map((read) => read.pathname)).toEqual([
    "/api/items/34/stores/1/price-reports", "/api/items/12/stores/2/price-reports",
  ]);
  expect(api.posts).toHaveLength(0);
});
