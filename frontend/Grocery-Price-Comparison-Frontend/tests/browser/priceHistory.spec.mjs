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

const historyUrl = "**/api/items/12/price-history";

async function openHistory(page, points, { failFirst = false } = {}) {
  await page.route("**/*", serveApp);
  await mockApi(page);
  await page.route(historyUrl, (route) => route.fulfill({ json: points }));
  if (failFirst) {
    await page.route(historyUrl, (route) => route.fulfill({ status: 503 }), { times: 1 });
  }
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

function rimi(recordedAt, cost, retailCost = null) {
  return { storeId: 2, storeName: "Rimi", recordedAt, cost, retailCost };
}

test("regular prices show a single price per date without a promotion key", async ({ page }) => {
  const section = await openHistory(page, [
    rimi("2026-10-01", 1.49),
    rimi("2026-10-02", 1.39, 1.39),
    rimi("2026-10-03", 1.59, 1.29),
  ]);
  await expect(section.getByRole("listitem")).toHaveText(["Rimi"]);
  await expect(section.locator("circle.recharts-line-dot")).toHaveCount(3);
  await expect(section.locator(".original-price-dot, .original-price-segment")).toHaveCount(0);
  await expect(section.getByText(/^(Offered|Original) price$/)).toHaveCount(0);
  await section.locator("circle.recharts-line-dot").nth(1).hover();
  const tooltip = section.getByRole("status");
  await expect(tooltip.locator("dt")).toHaveText(["Price"]);
  await expect(tooltip.locator("dd")).toHaveText(["1,39 €"]);
});

test("a single discounted observation displays both markers without a line", async ({ page }) => {
  const section = await openHistory(page, [rimi("2026-10-01", 1.19, 1.49)]);
  await expect(section.getByText("1 date")).toBeVisible();
  await expect(section.locator("circle.recharts-line-dot")).toHaveCount(2);
  await expect(section.locator("path.original-price-segment")).toHaveCount(0);
  await section.locator("circle.original-price-dot").hover();
  await expect(section.getByRole("status").locator("dd")).toHaveText(["1,19 €", "1,49 €"]);
});

test("empty history shows an empty state without a chart", async ({ page }) => {
  const section = await openHistory(page, []);
  await expect(section.getByText("No price history yet")).toBeVisible();
  await expect(section.getByRole("application")).toHaveCount(0);
  await expect(section.getByRole("list")).toHaveCount(0);
});

test("retry replaces the history error with the recovered chart", async ({ page }) => {
  const section = await openHistory(page, history, { failFirst: true });
  const error = page.getByRole("alert").filter({ hasText: "Could not load price history." });
  await expect(error).toBeVisible();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(section.getByText("5 dates")).toBeVisible();
  await expect(section.locator("circle.original-price-dot")).toHaveCount(3);
  await expect(error).toHaveCount(0);
});

for (const [gap, observations] of [
  ["a regular price", [rimi("2026-10-03", 1.49)]],
  ["a day without observations", []],
  ["a day with only another store's price", [
    { storeId: 1, storeName: "Maxima", recordedAt: "2026-10-03", cost: 1.59 },
  ]],
]) {
  test(`${gap} separates two visible promotion segments`, async ({ page }) => {
    const section = await openHistory(page, [
      rimi("2026-10-01", 1.29, 1.49),
      rimi("2026-10-02", 1.29, 1.49),
      ...observations,
      rimi("2026-10-04", 1.19, 1.59),
      rimi("2026-10-05", 1.19, 1.59),
    ]);
    await expect(section.getByText(observations.length ? "5 dates" : "4 dates")).toBeVisible();
    await expect(section.locator("circle.original-price-dot")).toHaveCount(4);
    const segments = section.locator("path.original-price-segment");
    await expect(segments).toHaveCount(2);
    // A horizontal SVG path has zero box height even when the stroke is visible.
    const bounds = await segments.evaluateAll((paths) => paths.map((path) => {
      const { x, width } = path.getBBox();
      const style = getComputedStyle(path);
      return {
        x, width,
        visible: path.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }),
        stroke: style.stroke,
        strokeWidth: parseFloat(style.strokeWidth),
      };
    }));
    for (const segment of bounds) {
      expect(segment.visible).toBe(true);
      expect(segment.stroke).not.toBe("none");
      expect(segment.strokeWidth).toBeGreaterThan(0);
      expect(segment.width).toBeGreaterThan(0);
    }
    expect(bounds[0].x + bounds[0].width).toBeLessThan(bounds[1].x);
  });
}

for (const timezoneId of ["UTC", "Europe/Vilnius"]) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId });

    test("keyboard selection preserves UTC dates and price pairs across midnight", async ({ page }) => {
      const section = await openHistory(page, [
        rimi("2026-10-01T22:30:00Z", 1.29, 1.49),
        rimi("2026-10-02T10:00:00Z", 1.59),
      ]);
      await expect(section.getByText("2 dates")).toBeVisible();
      const chart = section.getByRole("application", { name: "Price history by store" });
      await expect(chart.getByText("Oct 1")).toBeVisible();
      await expect(chart.getByText("Oct 2")).toBeVisible();
      await chart.focus();
      const tooltip = section.getByRole("status");
      await expect(tooltip.getByText("October 1, 2026")).toBeVisible();
      await expect(tooltip.locator("dd")).toHaveText(["1,29 €", "1,49 €"]);
      await chart.press("ArrowRight");
      await expect(tooltip.getByText("October 2, 2026")).toBeVisible();
      await expect(tooltip.locator("dd")).toHaveText(["1,59 €"]);
      await chart.press("ArrowLeft");
      await expect(tooltip.locator("dt")).toHaveText(["Discounted", "Original"]);
    });
  });
}

test.describe("phone", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

  test("the highest original at the chart edge can be tapped with a long store name", async ({ page }) => {
    const storeName = "Fresh Market International Superstore";
    const section = await openHistory(page, [
      rimi("2026-10-01", 1.49),
      rimi("2026-10-02", 1.29, 2),
    ].map((point) => ({ ...point, storeName })));
    const marker = section.locator("circle.original-price-dot");
    await expect(marker).toBeVisible();
    await section.scrollIntoViewIfNeeded();
    await marker.tap();
    const chart = await section.getByRole("application").boundingBox();
    const dot = await marker.boundingBox();
    expect(dot.y).toBeGreaterThan(chart.y);
    expect(dot.x + dot.width).toBeLessThan(chart.x + chart.width);
    const tooltip = section.getByRole("status");
    await expect(tooltip.getByText(storeName)).toBeVisible();
    await expect(tooltip.locator("dd")).toHaveText(["1,29 €", "2,00 €"]);
    await expect(section.getByRole("listitem")).toHaveText([storeName]);
    for (const element of [tooltip, section.getByRole("listitem")]) {
      await expect(element).toBeInViewport({ ratio: 1 });
      expect(await element.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    }
  });
});
