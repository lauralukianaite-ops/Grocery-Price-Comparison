import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Auth0Context } from "@auth0/auth0-react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { createServer } from "vite";

let server, PriceReportIndicator, PriceReportHistory, PriceReportForm;
let ProductCard, ProductDetailPage;

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    envDir: false,
    define: {
      "import.meta.env.VITE_AUTH0_DOMAIN": JSON.stringify("tenant.example.test"),
      "import.meta.env.VITE_AUTH0_CLIENT_ID": JSON.stringify("test"),
      "import.meta.env.VITE_AUTH0_AUDIENCE": JSON.stringify("test"),
    },
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  const ui = "/src/features/price-reports/ui";
  ({ default: PriceReportIndicator } = await server.ssrLoadModule(`${ui}/PriceReportIndicator.jsx`));
  ({ PriceReportHistory } = await server.ssrLoadModule(`${ui}/PriceReportDialog.jsx`));
  ({ default: PriceReportForm } = await server.ssrLoadModule(`${ui}/PriceReportForm.jsx`));
  ({ default: ProductCard } = await server.ssrLoadModule("/src/features/catalog/ui/ProductCard.jsx"));
  ({ default: ProductDetailPage } = await server.ssrLoadModule("/src/pages/ProductDetailPage.jsx"));
});

after(() => server?.close());

function indicator(properties) {
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(PriceReportIndicator, {
    itemId: 12, itemName: "Milk", storeId: 2, storeName: "Rimi", unitPrice: 1.29, ...properties,
  })));
}

function history(properties) {
  return renderToStaticMarkup(createElement(PriceReportHistory, properties));
}

function form(account) {
  const entry = createElement(PriceReportForm, { itemId: 12, storeId: 2, returnTo: "/products/12" });
  return renderToStaticMarkup(createElement(MemoryRouter, null,
    createElement(Auth0Context.Provider, { value: account }, entry)));
}

test("guests get a sign-in link and no price entry field", () => {
  const guest = form({ isAuthenticated: false });
  assert.match(guest, /href="\/sign-in"/);
  assert.match(guest, /Sign in to report a price/);
  assert.doesNotMatch(guest, /<input/);
  assert.doesNotMatch(form({ isLoading: true }), /<input|href="\/sign-in"/);
});

test("only an identified account gets the empty price form", () => {
  assert.doesNotMatch(form({ isAuthenticated: true }), /<input/);
  const signedIn = form({ isAuthenticated: true, user: { sub: "test-user" } });
  assert.match(signedIn, /Price you saw/);
  assert.match(signedIn, /inputMode="decimal"/);
  assert.match(signedIn, /type="submit"[^>]*disabled=""/);
  assert.match(signedIn, /One report per product and store each day/);
});

test("the indicator distinguishes missing, zero and singular counts and identifies the offer", () => {
  assert.match(indicator({}), /View price reports for Milk at Rimi/);
  assert.match(indicator({ priceReportCount: 0 }), /0 price reports for Milk at Rimi/);
  assert.match(indicator({ priceReportCount: 1 }), /1 price report for Milk at Rimi/);
  assert.equal(indicator({ itemId: "sample-milk" }), "");
  assert.equal(indicator({ storeId: null }), "");
});

const offers = [
  { storeId: 1, storeName: "Maxima", cost: 1.59, priceReportCount: 0 },
  { storeId: 2, storeName: "Rimi", cost: 1.29, priceReportCount: 3 },
];
const milk = { id: 12, name: "Milk", offers, bestOffer: offers[1] };

function card(product) {
  return renderToStaticMarkup(createElement(MemoryRouter, null,
    createElement(ProductCard, { product, discountCheck: { flags: [] } })));
}

test("the card reports only the displayed best offer outside the product link", () => {
  const html = card(milk);
  assert.match(html, /href="\/products\/12"/);
  assert.match(html, /<\/a>.*3 price reports for Milk at Rimi/);
  assert.doesNotMatch(html, /price reports for Milk at Maxima/);
  assert.match(card({ ...milk, offers: [offers[0]], bestOffer: offers[0] }), /0 price reports for Milk at Maxima/);
  assert.doesNotMatch(card({ ...milk, offers: [], bestOffer: null }), /price reports/);
  assert.doesNotMatch(card({ ...milk, id: "sample-milk" }), /price reports/);
});

test("product details expose one report action per displayed store, including zero reports", () => {
  const entry = { pathname: "/products/12", state: { product: milk } };
  const route = createElement(Route, { path: "/products/:productId", element: createElement(ProductDetailPage) });
  const html = renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [entry] },
    createElement(Routes, null, route)));
  assert.match(html, /0 price reports for Milk at Maxima/);
  assert.match(html, /3 price reports for Milk at Rimi/);
  assert.equal(html.match(/price reports for Milk/g)?.length, 2);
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
