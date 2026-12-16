import { expect, test } from "@playwright/test";
import { buildTestApp, mockApi, origin } from "./priceReportApp.mjs";

test.use({ baseURL: origin, channel: process.env.PLAYWRIGHT_CHANNEL, reducedMotion: "reduce" });

test("catalog and similar cards keep the best discount and other stores' warnings separate", async ({ page }) => {
  await page.route("**/*", await buildTestApp());
  await mockApi(page);
  const offers = [
    { storeId: 1, storeName: "Maxima", cost: 1.5, retailCost: 3 },
    { storeId: 2, storeName: "Rimi", cost: 1, retailCost: 1.25 },
    { storeId: 3, storeName: "Iki", cost: 2, retailCost: 4 },
  ];
  const milk = { id: 12, name: "Whole milk", offers };
  const bread = { id: 18, name: "Rye bread", offers };
  await page.route(/\/api\/items\?/, (route) => {
    const ids = new URL(route.request().url()).searchParams.get("ids");
    return route.fulfill({ json: ids ? [bread] : { items: [milk], totalCount: 1, page: 1, pageSize: 12 } });
  });
  const checks = [];
  await page.route("**/api/items/discount-check?*", (route) => {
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
  const badges = (container) => container.getByRole("button", { name: /discount at/ });
  await expect(badges(page)).toHaveText(labels);
  await badges(page).first().press("Enter");
  await expect(page.getByRole("dialog", { name: /Genuine discount at Rimi/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/products$/);
  expect(checks).toEqual(["12"]);

  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole("link", { name: "View Whole milk" }).click();
  const similar = page.getByRole("region", { name: "Similar products" });
  await expect(similar.getByRole("link", { name: "View Rye bread" })).toBeVisible();
  await expect(badges(similar)).toHaveText(labels);
  await expect(badges(similar.locator("a"))).toHaveCount(0);
  expect(await badges(similar).evaluateAll((buttons) =>
    buttons.every((button) => button.scrollWidth <= button.clientWidth))).toBe(true);
});
