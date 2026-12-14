import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

let server, PriceReportIndicator, PriceReportHistory;

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    envDir: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  const ui = "/src/features/price-reports/ui";
  ({ default: PriceReportIndicator } = await server.ssrLoadModule(`${ui}/PriceReportIndicator.jsx`));
  ({ PriceReportHistory } = await server.ssrLoadModule(`${ui}/PriceReportDialog.jsx`));
});

after(() => server?.close());

function indicator(properties) {
  return renderToStaticMarkup(createElement(PriceReportIndicator, {
    itemId: 12, itemName: "Milk", storeId: 2, storeName: "Rimi", unitPrice: 1.29, ...properties,
  }));
}

function history(properties) {
  return renderToStaticMarkup(createElement(PriceReportHistory, properties));
}

test("the indicator distinguishes missing, zero and singular counts and identifies the offer", () => {
  assert.match(indicator({}), /View price reports for Milk at Rimi/);
  assert.match(indicator({ priceReportCount: 0 }), /0 price reports for Milk at Rimi/);
  assert.match(indicator({ priceReportCount: 1 }), /1 price report for Milk at Rimi/);
  assert.equal(indicator({ itemId: "sample-milk" }), "");
  assert.equal(indicator({ storeId: null }), "");
});

test("history shows every observation with Vilnius time and euro prices", () => {
  const row = { reportedAtUtc: "2026-12-14T22:55:00Z", reportedPrice: 2.89 };
  const summer = { reportedAtUtc: "2026-07-14T22:55:00Z", reportedPrice: 1.15 };
  const html = history({ reports: [row, row, summer] });
  assert.equal(html.match(/15 Dec, 00:55/g)?.length, 2);
  assert.match(html, /15 Jul, 01:55/);
  assert.match(html, /2,89\s*€/);
  assert.match(html, /1,15\s*€/);
});

test("loading, failed and empty histories have distinct feedback", () => {
  assert.match(history({ isLoading: true }), /role="status"[^>]*>Loading price reports/);
  const error = history({ error: new Error("Request failed") });
  assert.match(error, /role="alert"/);
  assert.match(error, /Retry/);
  assert.match(history({ reports: [] }), /No one has reported a price/);
});
