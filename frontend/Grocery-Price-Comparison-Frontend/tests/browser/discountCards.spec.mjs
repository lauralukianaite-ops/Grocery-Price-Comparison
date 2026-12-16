import { expect, test } from "@playwright/test";
import { buildTestApp, mockApi, origin } from "./priceReportApp.mjs";

test.use({ baseURL: origin, channel: process.env.PLAYWRIGHT_CHANNEL, reducedMotion: "reduce" });

const discountEndpoint = "**/api/items/discount-check?*";
const badges = (container) => container.getByRole("button", { name: /discount at/ });
const rimi = { storeId: 2, storeName: "Rimi", cost: 1, retailCost: 1.25 };
let serveApp;

test.beforeAll(async () => {
  serveApp = await buildTestApp();
});

test.beforeEach(async ({ page }) => {
  await page.route("**/*", serveApp);
  await mockApi(page);
});

async function mockCatalog(page, items) {
  await page.route(/\/api\/items\?/, (route) =>
    route.fulfill({ json: { items, totalCount: items.length, page: 1, pageSize: 12 } }));
}

test("catalog and similar cards keep the best discount and other stores' warnings separate", async ({ page }) => {
  const offers = [
    { storeId: 1, storeName: "Maxima", cost: 1.5, retailCost: 3 },
    rimi,
    { storeId: 3, storeName: "Iki", cost: 2, retailCost: 4 },
  ];
  const milk = { id: 12, name: "Whole milk", offers };
  const bread = { id: 18, name: "Rye bread", offers };
  await page.route(/\/api\/items\?/, (route) => {
    const ids = new URL(route.request().url()).searchParams.get("ids");
    return route.fulfill({ json: ids ? [bread] : { items: [milk], totalCount: 1, page: 1, pageSize: 12 } });
  });
  const checks = [];
  await page.route(discountEndpoint, (route) => {
    const id = new URL(route.request().url()).searchParams.get("ids");
    checks.push(id);
    return route.fulfill({ json: { [id]: [
      { ...offers[0], verdict: "False" },
      { ...offers[1], verdict: "Real" },
      { ...offers[2], verdict: "Exaggerated" },
    ] } });
  });

  await page.goto("/products");
  const genuine = "Genuine discount at Rimi −20%";
  const labels = [genuine, "False discount at Maxima", "Exaggerated discount at Iki"];
  await expect(badges(page)).toHaveText(labels);
  await badges(page).first().press("Enter");
  await expect(page.getByRole("dialog", { name: /Genuine discount at Rimi/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/products$/);
  expect(checks).toEqual(["12"]);

  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole("link", { name: "View Whole milk" }).click();
  const prices = page.getByRole("region", { name: "Store prices" });
  const store = (name) => prices.locator('[data-slot="card"]').filter({ has: page.getByText(name, { exact: true }) });
  await expect(store("Maxima")).toContainText("False discount");
  await expect(store("Iki")).toContainText("Exaggerated discount");
  await expect(store("Rimi")).not.toContainText(/False discount|Exaggerated discount/);
  const similar = page.getByRole("region", { name: "Similar products" });
  await expect(similar.getByRole("link", { name: "View Rye bread" })).toBeVisible();
  await expect(badges(similar)).toHaveText(labels);
  await expect(badges(similar.locator("a"))).toHaveCount(0);
  expect(await badges(similar).evaluateAll((buttons) =>
    buttons.every((button) => button.scrollWidth <= button.clientWidth))).toBe(true);
});

test("only matching offers are verified in a batch with missing history and stale prices", async ({ page }) => {
  const items = ["Milk", "Bread", "Eggs", "Butter"].map((name, index) => ({
    id: 12 + index, name, offers: [rimi],
  }));
  items.push({ id: 16, name: "Flour", offers: [{ ...rimi, retailCost: null }] });
  await mockCatalog(page, items);
  const requests = [];
  await page.route(discountEndpoint, (route) => {
    requests.push(new URL(route.request().url()).searchParams.getAll("ids"));
    return route.fulfill({ json: {
      12: [],
      13: [{ ...rimi, cost: 0.9, verdict: "Real" }],
      14: [{ ...rimi, retailCost: 1.5, verdict: "Real" }],
      15: [{ ...rimi, verdict: "Real" }],
    } });
  });

  await page.goto("/products");
  const card = (name) => page.locator('[data-slot="card"]').filter({
    has: page.getByRole("link", { name: `View ${name}`, exact: true }),
  });
  await expect(badges(card("Butter"))).toHaveText("Genuine discount at Rimi −20%");
  expect(requests).toEqual([["12", "13", "14", "15"]]);
  await expect(badges(page)).toHaveCount(1);
  for (const name of ["Milk", "Bread", "Eggs"]) {
    await expect(card(name)).toContainText("Advertised −20%");
  }
  await expect(card("Flour")).not.toContainText(/Advertised|discount at/);
  await expect(page.getByRole("button", { name: "Retry discount checks" })).toHaveCount(0);
});

test("an unverified best offer keeps its own percentage beside another store's warning", async ({ page }) => {
  const maxima = { storeId: 1, storeName: "Maxima", cost: 1.5, retailCost: 3 };
  await mockCatalog(page, [{ id: 12, name: "Milk", offers: [maxima, rimi] }]);
  await page.route(discountEndpoint, (route) =>
    route.fulfill({ json: { 12: [{ ...maxima, verdict: "Exaggerated" }] } }));

  await page.goto("/products");
  await expect(badges(page)).toHaveText("Exaggerated discount at Maxima");
  await expect(page.getByText("Advertised −20% at Rimi", { exact: true })).toBeVisible();
  await expect(page.getByText(/50%/)).toHaveCount(0);
});

test("loading and failed checks keep the advertised price until a successful retry", async ({ page }) => {
  await mockCatalog(page, [{ id: 12, name: "Milk", offers: [rimi] }]);
  const pending = Promise.withResolvers();
  let attempts = 0;
  await page.route(discountEndpoint, async (route) => {
    if (++attempts === 1) {
      await pending.promise;
      return route.fulfill({ status: 503 });
    }
    return route.fulfill({ json: { 12: [{ ...rimi, verdict: "Real" }] } });
  });

  const advertised = page.getByText("Advertised −20%", { exact: true });
  const retry = page.getByRole("button", { name: "Retry discount checks" });
  try {
    await page.goto("/products");
    await expect.poll(() => attempts).toBe(1);
    await expect(advertised).toBeVisible();
    await expect(badges(page)).toHaveCount(0);
    await expect(retry).toHaveCount(0);
  } finally {
    pending.resolve();
  }
  await expect(retry).toBeVisible();
  await expect(advertised).toBeVisible();
  await expect(badges(page)).toHaveCount(0);
  await retry.click();
  await expect(badges(page)).toHaveText("Genuine discount at Rimi −20%");
  await expect(advertised).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  expect(attempts).toBe(2);
});

test("filtering out the discounted store removes its badge and skips a redundant check", async ({ page }) => {
  let checks = 0;
  await page.route(discountEndpoint, (route) => {
    checks++;
    return route.fulfill({ json: { 12: [{ ...rimi, cost: 1.29, retailCost: 1.89, verdict: "Real" }] } });
  });
  await page.goto("/products");
  await expect(badges(page)).toHaveText("Genuine discount at Rimi −32%");
  const maxima = page.getByRole("checkbox", { name: "Maxima" });
  await maxima.click();
  await expect(maxima).toBeChecked();
  await expect(page.getByRole("button", { name: /price reports for Whole milk at Maxima/ })).toBeVisible();
  await expect(badges(page)).toHaveCount(0);
  await expect(page.getByText(/Advertised/)).toHaveCount(0);
  expect(checks).toBe(1);
  await maxima.click();
  await expect(maxima).not.toBeChecked();
  await expect(badges(page)).toHaveText("Genuine discount at Rimi −32%");
  expect(checks).toBe(2);
});

test.describe("narrow touch screens", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });

  test("long names wrap and the explanation opens and closes without navigating", async ({ page }) => {
    const offer = { ...rimi, storeName: "VeryLongStoreNameWithoutSpacesForWrapping", cost: 1.24 };
    await mockCatalog(page, [{ id: 12, name: "Milk", offers: [offer] }]);
    await page.route(discountEndpoint, (route) =>
      route.fulfill({ json: { 12: [{ ...offer, verdict: "Real" }] } }));
    await page.goto("/products");
    const badge = badges(page);
    await expect(badge).toHaveText(`Genuine discount at ${offer.storeName} <1% off`);
    const fits = (node) => node.scrollWidth <= node.clientWidth &&
      node.getBoundingClientRect().left >= 0 && node.getBoundingClientRect().right <= window.innerWidth;
    await badge.scrollIntoViewIfNeeded();
    expect(await badge.evaluate(fits)).toBe(true);
    await badge.tap();
    const explanation = page.getByRole("dialog", { name: /Genuine discount/ });
    await expect(explanation).toContainText("30-day low");
    await expect.poll(() => explanation.evaluate(fits)).toBe(true);
    await page.touchscreen.tap(4, 4);
    await expect(explanation).toHaveCount(0);
    await expect(page).toHaveURL(/\/products$/);
  });
});
