import { expect, test } from "@playwright/test";
import { buildTestApp, mockApi, origin } from "./priceReportApp.mjs";

test.use({ baseURL: origin, channel: process.env.PLAYWRIGHT_CHANNEL, reducedMotion: "reduce" });

test("catalog requests relevance for searches and respects manual sorting", async ({ page }) => {
  await page.route("**/*", await buildTestApp());
  await mockApi(page);
  const requests = [];
  page.on("request", (request) => {
    const { pathname, searchParams } = new URL(request.url());
    if (pathname === "/api/items" && !searchParams.has("ids")) {
      requests.push([searchParams.get("query"), searchParams.get("sort")]);
    }
  });
  const search = page.getByRole("searchbox", { name: "Search all products" });
  const sort = page.getByRole("combobox", { name: "Sort by" });
  const relevance = page.getByRole("option", { name: "Relevance" });
  const expectRequest = (query, order) =>
    expect.poll(() => requests.at(-1)).toEqual([query, order]);

  await page.goto("/products");
  await expectRequest(null, "discount-high");
  await sort.click();
  await expect(page.getByRole("option", { name: "Discount: highest first" })).toBeVisible();
  await expect(relevance).toHaveCount(0);
  await page.keyboard.press("Escape");

  await search.fill("milk");
  await expect(sort).toContainText("Relevance");
  await expectRequest("milk", "relevance");
  await sort.click();
  await page.getByRole("option", { name: "Discount: highest first" }).click();
  await expectRequest("milk", "discount-high");
  await search.fill("whole milk");
  await expectRequest("whole milk", "discount-high");
  await page.reload();
  await expect(sort).toContainText("Discount: highest first");

  await search.clear();
  await expectRequest(null, "discount-high");
  await expect(page).toHaveURL("/products?sort=discount-high");
  await page.reload();
  await search.fill("bread");
  await expectRequest("bread", "discount-high");
  await expect(sort).toContainText("Discount: highest first");

  await sort.click();
  await relevance.click();
  await expectRequest("bread", "relevance");
  await search.clear();
  await expectRequest(null, "discount-high");
  await expect(sort).toContainText("Discount: highest first");
  await expect(page).toHaveURL("/products");
});
