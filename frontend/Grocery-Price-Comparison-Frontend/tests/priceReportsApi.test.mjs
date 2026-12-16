import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const baseUrl = "https://shop.example.test/api";
let server, catalog, reports;

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    configFile: false,
    envDir: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    define: { "import.meta.env.VITE_PRODUCTION_API_URL": JSON.stringify(baseUrl) },
  });
  catalog = await server.ssrLoadModule("/src/features/catalog/api/catalogApi.js");
  reports = await server.ssrLoadModule("/src/features/price-reports/api/priceReportsApi.js");
});

after(() => server?.close());

test("basket responses refresh cached counts per store without letting stale or cancelled reads overwrite them", async (t) => {
  const { priceReportHistory } = await server.ssrLoadModule("/src/features/price-reports/model/priceReportStore.js");
  const { getBasketResult } = await server.ssrLoadModule("/src/features/basket/api/basketSnapshotApi.js");
  const { calculateBasket } = await server.ssrLoadModule("/src/features/basket/api/basketApi.js");
  const { getSavedBasket, recalculateSavedBasket } = await server.ssrLoadModule("/src/features/account/savedBasketsApi.js");
  const pending = Promise.withResolvers();
  const snapshot = (count) => ({
    storeId: 1, rows: [{ itemId: 12, priceReportCount: count }],
    alternatives: [{ storeId: 2, rows: [{ itemId: 12, priceReportCount: count + 1 }] }],
  });
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    if (url.endsWith("/price-reports")) return Response.json([]);
    if (url.endsWith("/baskets/old")) return pending.promise;
    if (url.endsWith("/baskets")) return Response.json(snapshot(0));
    if (url.endsWith("/recalculate")) return Response.json(snapshot(4));
    return Response.json(snapshot(2));
  });
  // Only previously opened offers have cache entries.
  for (const storeId of [1, 2]) {
    const close = priceReportHistory.watch(12, storeId);
    close();
  }
  const counts = () => [1, 2].map((id) => priceReportHistory.store.getState()[`12:${id}`].count);
  await getBasketResult("current");
  assert.deepEqual(counts(), [2, 3]);
  const stale = getBasketResult("old");
  assert.deepEqual(await calculateBasket({ items: [] }), snapshot(0));
  assert.deepEqual(counts(), [0, 1]);
  pending.resolve(Response.json(snapshot(9)));
  await stale;
  assert.deepEqual(counts(), [0, 1]);
  await getSavedBasket(7);
  assert.deepEqual(counts(), [2, 3]);
  await recalculateSavedBasket(7, {});
  assert.deepEqual(counts(), [4, 5]);
  const request = new AbortController();
  const cancelled = getBasketResult("cancelled", request.signal);
  request.abort();
  await cancelled;
  assert.deepEqual(counts(), [4, 5]);
  const historyRequests = fetch.mock.calls.filter(({ arguments: [url] }) => url.endsWith("/price-reports"));
  assert.equal(historyRequests.length, 2);
});

test("catalog keeps each store's count and resolves tied best offers without fetching history", async (t) => {
  const offers = [
    { storeId: 3, cost: 3, priceReportCount: 7 },
    { storeId: 2, cost: 2, priceReportCount: 0 },
    { storeId: 1, cost: 2, priceReportCount: 4 },
  ];
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ items: [{ id: 12, offers }], page: 2, pageSize: 1, totalCount: 5 }));

  const page = await catalog.getCatalog({ page: 2, pageSize: 1 });
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(page.page, 2);
  const [product] = page.items;
  assert.deepEqual(product.offers.map((offer) => offer.priceReportCount), [7, 0, 4]);
  assert.equal(product.bestOffer.storeId, 1);
  assert.equal(product.bestOffer.priceReportCount, 4);
});

test("lookup by ID distinguishes missing counts from zero and uses the cheapest store", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json([{
    id: 12,
    offers: [{ storeId: 1, cost: 3 }, { storeId: 2, cost: 2, priceReportCount: 0 }],
  }]));
  const [product] = await catalog.getProductsByIds([12]);
  assert.equal(product.offers[0].priceReportCount, null);
  assert.equal(product.bestOffer.priceReportCount, 0);
});

test("report history is public, cancellable and scoped to the requested store", async (t) => {
  const history = [{ storeId: 2, reportedPrice: 2.89, reportedAtUtc: "2026-12-14T12:55:00Z" }];
  const { signal } = new AbortController();
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, baseUrl + "/items/12/stores/2/price-reports");
    assert.equal(options.method ?? "GET", "GET");
    assert.equal(options.signal, signal);
    assert.equal(new Headers(options.headers).has("Authorization"), false);
    return Response.json(history);
  });
  assert.deepEqual(await reports.getPriceReports(12, 2, signal), history);
});

test("submission forwards the account request options and sends the observed price", async (t) => {
  const { signal } = new AbortController();
  const headers = { Authorization: "Bearer test-token" };
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, baseUrl + "/items/12/price-reports");
    assert.equal(options.method, "POST");
    assert.equal(options.signal, signal);
    assert.equal(options.headers.Authorization, headers.Authorization);
    assert.equal(options.headers["Content-Type"], "application/json");
    assert.deepEqual(JSON.parse(options.body), { storeId: 2, reportedPrice: 2.89 });
    return Response.json({ reportId: 42 }, { status: 201 });
  });
  const result = await reports.submitPriceReport(12, 2, "2,89", { signal, headers });
  assert.deepEqual(result, { reportId: 42 });
});

test("invalid prices are rejected before sending a request", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ reportId: 42 }));
  for (const price of ["0.001", "1.235", 0, 1000.01, "2.89abc"]) {
    await assert.rejects(reports.submitPriceReport(12, 2, price), /Enter a price/);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("a duplicate report keeps its status for the form and is never retried", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    new Response("You have already reported this product today.", { status: 409 }));
  await assert.rejects(reports.submitPriceReport(12, 2, 1.15), { status: 409 });
  assert.equal(fetch.mock.callCount(), 1);
});
