import { fileURLToPath } from "node:url";
import { build } from "vite";

export const origin = "https://shop.example.test";

// Use the application's entry point, routes, lazy chunks and CSS without a live server or .env files.
export async function buildTestApp() {
  const { output } = await build({
    envDir: false,
    logLevel: "error",
    resolve: {
      alias: {
        "./features/account/AccountProvider.jsx": fileURLToPath(new URL("./MockAccountProvider.jsx", import.meta.url)),
      },
    },
    define: {
      "import.meta.env.VITE_PRODUCTION_API_URL": JSON.stringify(origin + "/api"),
      "import.meta.env.VITE_TESTING_MODE": JSON.stringify("false"),
      "import.meta.env.VITE_AUTH0_DOMAIN": JSON.stringify("login.example.test"),
      "import.meta.env.VITE_AUTH0_CLIENT_ID": JSON.stringify("test-client"),
      "import.meta.env.VITE_AUTH0_AUDIENCE": JSON.stringify("test-api"),
    },
    build: { write: false },
  });
  const files = new Map(output.map((file) => ["/" + file.fileName, file.code ?? file.source]));
  const types = { html: "text/html", js: "text/javascript", css: "text/css", woff2: "font/woff2" };
  return (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    const path = request.isNavigationRequest() ? "/index.html" : url.pathname;
    const body = files.get(path);
    if (!body) return route.abort();
    return route.fulfill({ contentType: types[path.split(".").pop()], body: Buffer.from(body) });
  };
}

const offers = [
  { storeId: 1, storeName: "Maxima", cost: 1.59, priceReportCount: 0 },
  { storeId: 2, storeName: "Rimi", cost: 1.29, retailCost: 1.89, priceReportCount: 3 },
];
const milk = { id: 12, name: "Whole milk", offers };
const bread = { id: 18, name: "Rye bread", offers: [{ ...offers[0], priceReportCount: 1 }] };
export const basketId = "00000000-0000-0000-0000-000000000123";
const row = { position: 1, itemId: 12, itemName: "Whole milk", quantity: 2, unitCost: 1.29, rowTotal: 2.58, priceReportCount: 3 };
const alternative = {
  storeId: 1, storeName: "Maxima", grandTotal: 3.18, groceriesTotal: 3.18, travelCost: 0,
  rows: [{ ...row, itemId: 34, itemName: "Organic milk", unitCost: 1.59, rowTotal: 3.18, priceReportCount: 0 }],
};
const basket = {
  id: basketId, storeId: 2, storeName: "Rimi", grandTotal: 2.58, groceriesTotal: 2.58, travelCost: 0,
  requestItems: [{ itemId: 12, quantity: 2 }], rows: [row], alternatives: [alternative],
};

export async function mockApi(page) {
  const api = { reads: [], posts: [], calculations: [], postStatus: 201, failHistory: false };
  await page.route(origin + "/api/**", (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    const json = (body) => route.fulfill({ json: body });
    const authorization = request.headers().authorization;
    if (pathname.endsWith("/price-reports")) {
      if (request.method() === "POST") {
        api.posts.push({ pathname, body: request.postDataJSON(), authorization });
        return route.fulfill({ status: api.postStatus, json: { reportId: 42 } });
      }
      api.reads.push({ pathname, authorization });
      if (api.failHistory) return route.fulfill({ status: 503 });
      const [, item, store] = pathname.match(/items\/(\d+)\/stores\/(\d+)/);
      const count = item === "18" ? 1 : store === "2" ? 3 : 0;
      const reports = Array.from({ length: count }, () => ({ reportedPrice: 1.45 }));
      if (api.postStatus === 201) {
        for (const post of api.posts) {
          if (post.pathname === `/api/items/${item}/price-reports` && post.body.storeId === Number(store)) {
            reports.unshift(post.body);
          }
        }
      }
      return json(reports.map((report) => ({ ...report, storeId: Number(store), reportedAtUtc: "2026-01-15T10:52:00Z" })));
    }
    if (pathname === "/api/items/stores") return json(offers.map((offer) => ({ id: offer.storeId, name: offer.storeName })));
    if (pathname === "/api/items") {
      if (searchParams.has("ids")) return json([searchParams.get("ids") === "12" ? milk : bread]);
      const filter = searchParams.get("storeIds");
      const selected = filter ? offers.filter((offer) => String(offer.storeId) === filter) : offers;
      return json({ items: [{ ...milk, offers: selected }, bread], totalCount: 2, page: 1, pageSize: 12 });
    }
    if (pathname === "/api/items/discount-check") return json({ 12: [{ ...offers[1], verdict: "False" }] });
    if (pathname.endsWith("/price-history")) return json([]);
    if (pathname.startsWith("/api/items/search/")) return json({ similarItems: [{ id: 18 }] });
    if (pathname === "/api/baskets") {
      const calculation = request.postDataJSON();
      api.calculations.push(calculation);
      return json(calculation.bannedIds?.length ? { ...basket, ...alternative, alternatives: [] } : basket);
    }
    if (pathname === `/api/baskets/${basketId}` || pathname === "/api/saved-baskets/7") return json(basket);
    if (pathname === "/api/saved-baskets") return json([{ id: 7, name: "Weekly groceries" }]);
    if (pathname === "/api/users/me/settings") return json({});
    return route.fulfill({ status: 404 });
  });
  return api;
}
