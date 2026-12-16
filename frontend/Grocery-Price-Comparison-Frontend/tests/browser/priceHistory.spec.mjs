import { expect, test } from "@playwright/test";
import { buildTestApp, mockApi, origin } from "./priceReportApp.mjs";

let serveApp;
test.use({ baseURL: origin, channel: process.env.PLAYWRIGHT_CHANNEL, reducedMotion: "reduce" });
test.beforeAll(async () => {
  serveApp = await buildTestApp();
});

const history = [
  ["2026-10-01", 1.49, null],
  ["2026-10-02", 1.29, 1.49],
  ["2026-10-03", 1.39, 1.49],
  ["2026-10-05", 1.29, 1.49],
  ["2026-10-06", 1.39, null],
].flatMap(([date, cost, retailCost]) => {
  const recordedAt = `${date}T12:00:00Z`;
  return [
    { storeId: 2, storeName: "Rimi", recordedAt, cost, retailCost },
    { storeId: 1, storeName: "Maxima", recordedAt, cost: 1.59, retailCost: null },
  ];
});

async function openHistory(page, points) {
  await page.route("**/*", serveApp);
  await mockApi(page);
  await page.route("**/api/items/12/price-history", (route) => route.fulfill({ json: points }));
  await page.goto("/products/12");
  return page.getByRole("region", { name: "Price history" });
}

test("the chart groups prices by store and only connects consecutive original prices", async ({ page }) => {
  const section = await openHistory(page, history);
  await expect(section.getByText("5 dates")).toBeVisible();
  const legend = section.getByRole("list", { name: "Stores" });
  await expect(legend.getByRole("listitem")).toHaveText(["Rimi", "Maxima"]);
  await expect(section.getByText("Offered price", { exact: true })).toBeVisible();
  await expect(section.getByText("Original price", { exact: true })).toBeVisible();

  const chart = section.locator('[data-slot="chart"]');
  const originals = chart.locator("circle.original-price-dot");
  await expect(originals).toHaveCount(3);
  const segment = chart.locator("path.original-price-segment");
  await expect(segment).toHaveCount(1);
  await expect(segment).toHaveAttribute("stroke-dasharray", "6 4");
  // The segment ends on 3 Oct. The original on 5 Oct is an isolated marker.
  const bounds = await segment.evaluate((path) => {
    const box = path.getBBox();
    return [box.x, box.x + box.width];
  });
  const centers = await originals.evaluateAll((dots) => dots.map((dot) => dot.cx.baseVal.value));
  expect(bounds[0]).toBeCloseTo(centers[0]);
  expect(bounds[1]).toBeCloseTo(centers[1]);
  expect(bounds[1]).toBeLessThan(centers[2]);

  await originals.first().hover();
  const tooltip = section.getByRole("status");
  await expect(tooltip.getByText("October 2, 2026")).toBeVisible();
  await expect(tooltip.getByText("Rimi")).toHaveCount(1);
  await expect(tooltip.getByText("Maxima")).toHaveCount(1);
  await expect(tooltip.locator("dt")).toHaveText(["Discounted", "Original", "Price"]);
  await expect(tooltip.locator("dd")).toHaveText(["1,29 €", "1,49 €", "1,59 €"]);

  await originals.last().hover();
  await expect(tooltip.getByText("October 5, 2026")).toBeVisible();
  await expect(tooltip.locator("dd")).toHaveText(["1,29 €", "1,49 €", "1,59 €"]);
});
