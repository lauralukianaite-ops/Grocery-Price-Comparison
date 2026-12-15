import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { createServer } from "vite";

const basket = {
  storeId: 1,
  storeName: "Rimi",
  grandTotal: 22.97,
  groceriesTotal: 22.97,
  travelCost: 0,
  rows: [{ position: 1, itemId: 10, itemName: "Apples", quantity: 1, unitCost: 22.97, rowTotal: 22.97 }],
};

const alternative = {
  storeId: 2,
  storeName: "Maxima",
  grandTotal: 22.97,
  groceriesTotal: 22.97,
  travelCost: 0,
  rows: [{ ...basket.rows[0], itemId: 11, itemName: "Granny Smith apples" }],
};

let server;
let BasketResultDetails;
let BasketResultRows;
let BasketResultPanel;
let BasketSummary;
let SharedBasketCard;

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false },
  });
  ({ default: BasketResultDetails, BasketResultRows } = await server.ssrLoadModule("/src/features/basket/ui/BasketResultDetails.jsx"));
  ({ default: BasketResultPanel } = await server.ssrLoadModule("/src/features/basket/ui/BasketResultPanel.jsx"));
  ({ default: BasketSummary } = await server.ssrLoadModule("/src/features/basket/ui/BasketSummary.jsx"));
  ({ SharedBasketCard } = await server.ssrLoadModule("/src/pages/SharedBasketPage.jsx"));
});

after(async () => server?.close());

function renderInRouter(Component, props, entry = "/") {
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [entry] }, createElement(Component, props)));
}

function renderResult(result, Component = BasketResultPanel) {
  return renderInRouter(Component, { result });
}

test("the basket shows all stores in API order with localized totals and price differences", () => {
  const html = renderResult({
    ...basket,
    alternatives: [
      alternative,
      { storeId: 3, storeName: "Iki", grandTotal: 24.10, rows: basket.rows },
    ],
  });

  assert.match(html, /Compare stores.*Rimi.*Maxima.*Iki.*Apples/);
  assert.match(html, /Groceries only.*22,97\s€.*Lowest total/);
  assert.match(html, /Maxima.*22,97\s€.*Same total/);
  assert.match(html, /Iki.*24,10\s€.*1,13\s€ more/);
});

test("the lowest-total store is selected and its products are shown in the shared details panel", () => {
  const html = renderResult({ ...basket, alternatives: [alternative] });
  const buttons = Array.from(html.matchAll(/<button[^>]*aria-controls="([^"]+)" aria-pressed="(true|false)"/g));

  assert.deepEqual(buttons.map(([, , pressed]) => pressed), ["true", "false"]);
  const detailsId = buttons[0][1];
  assert.equal(buttons[1][1], detailsId);
  assert.ok(html.includes(`id="${detailsId}"`));
  assert.match(html, /Matched products at Rimi.*Apples/);
  assert.doesNotMatch(html, /Granny Smith apples|Instead of:/);
});

test("alternative products show the cheapest basket's names by position and keep discount warnings", () => {
  const milk = { ...basket.rows[0], position: 2, itemId: 20, itemName: "Milk 1 L" };
  const html = renderInRouter(BasketResultRows, {
    cheapestRows: [...basket.rows, milk],
    rows: [
      { ...milk, itemId: 21, itemName: "Milk 900 ml", verdict: "False" },
      { ...alternative.rows[0], verdict: "Exaggerated" },
    ],
    stops: [],
  });

  const [milkRow, appleRow] = html.split("</li>");
  assert.match(milkRow, /Milk 900 ml.*Instead of: Milk 1 L.*False discount/);
  assert.match(appleRow, /Granny Smith apples.*Instead of: Apples.*Exaggerated discount/);
  assert.doesNotMatch(html, /Different match/);
});

test("matching names with different IDs and rows without a counterpart need no comparison", () => {
  const html = renderInRouter(BasketResultRows, {
    cheapestRows: basket.rows,
    rows: [
      { ...basket.rows[0], itemId: 11 },
      { ...basket.rows[0], position: 2, itemId: 12, itemName: "Pears" },
    ],
    stops: [],
  });

  assert.match(html, /Apples.*Pears/);
  assert.doesNotMatch(html, /Instead of:|Different match/);
});

test("travel is included when a distance is available even if it costs nothing", () => {
  const html = renderResult({
    ...basket,
    distanceKm: 2,
    alternatives: [{ ...alternative, grandTotal: 24.10 }],
  });

  assert.match(html, /Includes travel/);
  assert.match(html, /Matched products at Rimi.*Travel · 4\.0 km round trip.*0,00\s€/);
  assert.doesNotMatch(html, /Groceries only/);
  assert.doesNotMatch(html, /Suggested branch|Directions to Rimi/);
});

test("selecting a store changes products and directions while keeping the cheapest total as the baseline", () => {
  const selectedStore = {
    ...alternative, grandTotal: 25, groceriesTotal: 24, travelCost: 1, distanceKm: 2,
    locationAddress: "Vilniaus g. 12",
  };
  const html = renderInRouter(BasketResultPanel, {
    result: {
      ...basket, distanceKm: 1, stops: [{ storeId: 1, storeName: "Rimi", address: "Vilniaus g. 5" }],
      alternatives: [selectedStore],
    },
    selectedStore,
    startingPoint: { latitude: 54.68, longitude: 25.27 },
    onExclude() {},
  });

  assert.match(html, /Lowest basket total.*22,97\s€.*Maxima.*25,00\s€.*2,03\s€ more/);
  assert.match(html, /Matched products at Maxima.*4\.0 km round trip.*Directions to Maxima/);
  assert.match(html, /Granny Smith apples.*Instead of: Apples/);
  assert.doesNotMatch(html, /Vilniaus g\. 5|Open route in Google Maps|Exclude and recalculate/);
  const [, href] = html.match(/href="(https:\/\/www\.google\.com\/maps\/dir\/[^"]+)"/);
  const directions = new URL(href.replaceAll("&amp;", "&"));
  assert.equal(directions.searchParams.get("waypoints"), selectedStore.locationAddress);
  assert.equal(directions.searchParams.get("destination"), "54.68,25.27");
});

test("a suggested branch has a directions link for its own address", () => {
  const address = "Žirmūnų g. 10, Vilnius";
  const html = renderResult({ ...basket, locationAddress: address, alternatives: [] });

  assert.match(html, /Suggested branch.*Žirmūnų g\. 10, Vilnius.*Directions to Rimi/);
  const [, href] = html.match(/href="(https:\/\/www\.google\.com\/maps\/dir\/[^\"]+)"/);
  assert.equal(new URL(href.replaceAll("&amp;", "&")).searchParams.get("destination"), address);
});

test("a calculation with an empty alternatives list explains the single result", () => {
  const html = renderResult({ ...basket, alternatives: [] });

  assert.match(html, /Only one complete basket was found with these settings\./);
  assert.match(html, /Matched products at Rimi/);
  assert.doesNotMatch(html, /Compare stores/);
});

test("the exclusion button describes the recalculation it triggers", () => {
  const html = renderInRouter(BasketResultPanel, { result: basket, onExclude() {} });

  assert.match(html, /aria-label="Exclude and recalculate without Apples"/);
  assert.match(html, /Exclude and recalculate<\/button>/);
});

test("the draft estimate explains that grocery prices can come from different stores", () => {
  const html = renderInRouter(BasketSummary, { itemCount: 1, estimatedTotal: 1.39 });

  assert.match(html, /<h2[^>]*>Draft estimate<\/h2>/);
  assert.match(html, /Groceries.*1,39\s€.*Prices can come from different stores\./);
});

test("a blocked travel calculation links to the starting point and offers grocery-only calculation", () => {
  const calculationBlock = "Choose a starting point to include travel.";
  const html = renderInRouter(BasketResultPanel, {
    calculationBlock,
    includeTravel: true,
    onCalculate() {},
    onDisableTravel() {},
  });

  const [, messageId] = html.match(/<button[^>]*disabled[^>]*aria-describedby="([^"]+)"[^>]*>Calculate basket/);
  assert.ok(html.includes(`id="${messageId}" role="status"`));
  assert.ok(html.includes(calculationBlock));
  assert.match(html, /href="#basket-trip-start"[^>]*>Go to starting point/);
  assert.match(html, /Turn off travel<\/button>/);
});

test("an edited basket prompts recalculation while a new draft offers its first calculation", () => {
  const draft = { onCalculate() {} };
  const newDraft = renderInRouter(BasketResultPanel, draft);
  const editedDraft = renderInRouter(BasketResultPanel, { ...draft, hasCalculated: true, needsRecalculation: true });

  assert.match(newDraft, /Calculate cheapest basket/);
  assert.doesNotMatch(newDraft, /Basket changed/);
  assert.match(editedDraft, /Recalculate basket/);
  assert.match(editedDraft, /role="status"[^>]*>Basket changed\. Recalculate to compare stores again\./);
});

test("a failed recalculation shows the error and keeps the recalculate action available", () => {
  const html = renderInRouter(BasketResultPanel, {
    hasCalculated: true,
    error: "Basket calculation took too long. Please try again.",
    onCalculate() {},
  });

  assert.match(html, /Recalculate basket/);
  assert.match(html, /role="alert"[^>]*>Basket calculation took too long\. Please try again\./);
  assert.doesNotMatch(html, /Basket changed/);
});

test("a response without alternatives still displays the basket", () => {
  const html = renderResult(basket);

  assert.match(html, /Apples/);
  assert.doesNotMatch(html, /Compare stores|Only one complete basket/);
});

function renderSharedBasket(alternatives, entry) {
  // CopyBasketLink builds the share URL from the browser origin.
  globalThis.window = { location: { origin: "https://example.test" } };
  try {
    return renderInRouter(SharedBasketCard, {
      basket: {
        ...basket,
        id: "11111111-2222-3333-4444-555555555555",
        requestItems: [{ itemId: 10, quantity: 1 }],
        alternatives,
      },
    }, entry);
  } finally {
    delete globalThis.window;
  }
}

test("a shared basket lets recipients compare stores while keeping the result read-only", () => {
  const html = renderSharedBasket([alternative]);

  assert.match(html, /Compare stores.*Rimi.*Maxima.*Matched products at Rimi.*Apples/);
  assert.match(html, /Copy basket link.*Edit a copy/);
  assert.doesNotMatch(html, /Exclude|Recalculate|Calculate basket/i);
});

test("shared baskets still show the original products when no other store is available", () => {
  for (const alternatives of [[], undefined]) {
    const html = renderSharedBasket(alternatives);

    assert.match(html, /Basket total.*Apples.*Copy basket link.*Edit a copy/);
    assert.doesNotMatch(html, /Compare stores|Exclude|Recalculate/i);
  }
});

test("result details without comparison enabled omit the single-store message", () => {
  const html = renderResult({ ...basket, alternatives: [] }, BasketResultDetails);

  assert.match(html, /Apples/);
  assert.doesNotMatch(html, /Compare stores|Only one complete basket/);
});

test("calculated and saved rows use the matched offer count, including zero", () => {
  const result = { ...basket, rows: [{ ...basket.rows[0], priceReportCount: 0 }], alternatives: [alternative] };
  for (const component of [BasketResultPanel, BasketResultDetails]) {
    const html = renderResult(result, component);
    assert.match(html, /aria-label="0 price reports for Apples at Rimi in the last 7 days"/);
    assert.doesNotMatch(html, /reports for Granny Smith/);
  }
});

test("a shared report return selects only a store with the requested matched product", () => {
  const stores = [{ ...alternative, rows: [{ ...alternative.rows[0], priceReportCount: 3 }] }];
  const returned = renderSharedBasket(stores, "/basket/example?priceReport=11%3A2");
  assert.match(returned, /Matched products at Maxima.*3 price reports for Granny Smith apples at Maxima/);
  assert.doesNotMatch(returned, /reports for Apples at Rimi/);
  const stale = renderSharedBasket(stores, "/basket/example?priceReport=10%3A2");
  assert.match(stale, /Matched products at Rimi.*View price reports for Apples at Rimi/);
});

test("multi-store rows use their own stop and never guess a missing store", () => {
  const html = renderResult({
    ...basket,
    stops: [basket, alternative],
    rows: [
      { ...basket.rows[0], storeId: 2, priceReportCount: 1 },
      { ...basket.rows[0], position: 2, itemName: "Pears" },
    ],
  });
  assert.match(html, /1 price report for Apples at Maxima/);
  assert.doesNotMatch(html, /report for Apples at Rimi|reports for Pears/);
});
