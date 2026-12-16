import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_CATALOG_FILTERS,
  buildCatalogSearchParams,
  parseCatalogSearchParams,
} from "../src/features/catalog/catalogSearchParams.js";
import {
  compareCatalogProducts,
  getBestOffer,
  getDiscountCheckBatch,
  getDiscountPercentage,
  getProductDiscountPercentage,
  getVisibleDiscountFlags,
  isCatalogProductId,
} from "../src/features/catalog/catalogProducts.js";
import { formatDiscountVerdict } from "../src/features/catalog/productFormatting.js";

test("catalog opens with the highest discount unless a sort is selected", () => {
  const emptyUrl = new URLSearchParams();
  const defaultState = parseCatalogSearchParams(emptyUrl);
  assert.equal(defaultState.sort, "discount-high");
  assert.equal(buildCatalogSearchParams(emptyUrl, defaultState).has("sort"), false);

  const alphabeticalUrl = new URLSearchParams("sort=name");
  const alphabeticalState = parseCatalogSearchParams(alphabeticalUrl);
  assert.equal(alphabeticalState.sort, "name");
  assert.equal(buildCatalogSearchParams(emptyUrl, alphabeticalState).get("sort"), "name");
});

test("relevance is the default only for nonblank searches", () => {
  for (const [parameters, expectedSort] of [
    ["q=milk", "relevance"],
    ["q=milk&sort=relevance", "relevance"],
    ["q=milk&sort=invalid", "relevance"],
    ["q=+++&sort=relevance", "discount-high"],
    ["sort=relevance", "discount-high"],
  ]) {
    const url = new URLSearchParams(parameters);
    const state = parseCatalogSearchParams(url);
    assert.equal(state.sort, expectedSort, parameters);
    const canonical = buildCatalogSearchParams(url, state);
    assert.equal(canonical.has("sort"), false);
    assert.deepEqual(parseCatalogSearchParams(canonical), state);
  }
});

test("an explicit highest-discount sort survives blank searches and reloads", () => {
  let url = new URLSearchParams("q=milk&sort=discount-high");
  for (const query of ["", "bread", "   ", "tea"]) {
    url = buildCatalogSearchParams(url, { ...parseCatalogSearchParams(url), query });
    assert.equal(url.get("sort"), "discount-high");
    const restored = parseCatalogSearchParams(url);
    assert.equal(restored.sort, "discount-high");
    assert.equal(buildCatalogSearchParams(url, restored).get("sort"), "discount-high");
  }
});

test("filters and descending name sorting round-trip through shareable URLs", () => {
  const parameters = new URLSearchParams({
    q: "milk",
    page: "3",
    sort: "name-desc",
    stores: "2,1,2",
    minPrice: "1.20",
    maxPrice: "4",
    deals: "1",
  });
  const state = parseCatalogSearchParams(parameters);
  const url = buildCatalogSearchParams(new URLSearchParams("unrelated=keep"), state);

  assert.equal(url.get("stores"), "1,2");
  assert.equal(url.get("unrelated"), "keep");
  assert.deepEqual(parseCatalogSearchParams(url), state);
});

test("existing store-name bookmarks remain supported", () => {
  const state = parseCatalogSearchParams(new URLSearchParams("store=Rimi&sort=price-high"));
  const url = buildCatalogSearchParams(new URLSearchParams(), state);

  assert.equal(state.store, "Rimi");
  assert.equal(state.storeIds, "");
  assert.equal(url.get("store"), "Rimi");
});

test("clearing filters removes old and new filter parameters", () => {
  const parameters = new URLSearchParams("store=Rimi&stores=1&minPrice=1&maxPrice=5&deals=1&page=3");
  const cleared = buildCatalogSearchParams(parameters, {
    ...parseCatalogSearchParams(parameters),
    ...DEFAULT_CATALOG_FILTERS,
    page: 1,
  });

  for (const name of ["store", "stores", "minPrice", "maxPrice", "deals", "page"]) {
    assert.equal(cleared.has(name), false);
  }
});

test("invalid pagination, sort, and prices use safe defaults", () => {
  const state = parseCatalogSearchParams(new URLSearchParams(
    "page=-4&sort=invalid&minPrice=-1&maxPrice=Infinity",
  ));

  assert.equal(state.page, 1);
  assert.equal(state.sort, "discount-high");
  assert.equal(state.minPrice, "");
  assert.equal(state.maxPrice, "");
});

test("all sorting directions use current offers and stable ordering", () => {
  const products = [
    { id: 1, name: "Apple", offers: [{ cost: 50, retailCost: 100 }] },
    { id: 2, name: "Milk", offers: [{ cost: 1, retailCost: 1 }, { cost: 2, retailCost: 8 }] },
    { id: 3, name: "Orange", offers: [] },
    { id: 4, name: "Banana", offers: [{ cost: 2, retailCost: null }] },
  ].map((product) => ({ ...product, bestOffer: getBestOffer(product.offers) }));
  const expectedOrders = [
    ["relevance", [1, 2, 3, 4]],
    ["discount-high", [2, 1, 4, 3]],
    ["discount-low", [4, 1, 2, 3]],
    ["price-low", [2, 4, 1, 3]],
    ["price-high", [1, 4, 2, 3]],
    ["name", [1, 4, 2, 3]],
    ["name-desc", [3, 2, 4, 1]],
  ];

  for (const [sort, expectedIds] of expectedOrders) {
    const sortedIds = [...products]
      .sort((left, right) => compareCatalogProducts(left, right, sort))
      .map(({ id }) => id);
    assert.deepEqual(sortedIds, expectedIds, sort);
  }

  assert.equal(getDiscountPercentage(products[1].bestOffer), 0);
  assert.equal(getProductDiscountPercentage(products[1]), 75);
});

test("the cheapest offer uses store ID to break price ties without changing the input", () => {
  const offers = [
    { storeId: 3, cost: 5 },
    { storeId: 2, cost: 2 },
    { storeId: 1, cost: 2 },
  ];
  const original = structuredClone(offers);

  assert.equal(getBestOffer(offers).storeId, 1);
  assert.deepEqual(offers, original);
  assert.equal(getBestOffer([]), null);
});

test("discount labels match each backend verdict and omit unknown values", () => {
  assert.equal(formatDiscountVerdict("Real"), "Genuine discount");
  assert.equal(formatDiscountVerdict("Exaggerated"), "Exaggerated discount");
  assert.equal(formatDiscountVerdict("False"), "False discount");
  assert.equal(formatDiscountVerdict("Unknown"), null);
  assert.equal(formatDiscountVerdict(null), null);
  assert.equal(formatDiscountVerdict(undefined), null);
});

test("discount batches track each store's prices and recording time even when item IDs stay the same", () => {
  const offer = { storeId: 2, cost: 6, retailCost: 8, recordedAt: "2026-01-01" };
  const batch = (changes) => getDiscountCheckBatch([{ id: 12, offers: [{ ...offer, ...changes }] }]);
  const original = batch({});
  for (const change of [{ storeId: 3 }, { cost: 5 }, { retailCost: 9 }, { recordedAt: "2026-01-02" }]) {
    const updated = batch(change);
    assert.equal(updated.idsKey, original.idsKey);
    assert.notEqual(updated.offersKey, original.offersKey);
  }
  assert.equal(batch({ cost: 8 }).idsKey, "");
});

test("discount batches ignore ordering, duplicate IDs, report counts and undiscounted offers", () => {
  const offer = { storeId: 2, cost: 6, retailCost: 8 };
  const otherStore = { ...offer, storeId: 1 };
  const milk = { id: 12, offers: [offer, otherStore] };
  const bread = { id: 18, offers: [otherStore] };
  const original = getDiscountCheckBatch([milk, bread]);
  const updated = getDiscountCheckBatch([
    null, { ...milk, id: "sample" }, bread, bread,
    { ...milk, offers: [otherStore, { ...offer, priceReportCount: 2 }, { storeId: 3, cost: 5 }] },
  ]);
  assert.equal(updated.idsKey, "12,18");
  assert.equal(updated.offersKey, original.offersKey);
  assert.equal(milk.offers[0], offer);
});

test("card checks accept matching genuine discounts and prefer warnings for conflicting verdicts", () => {
  const offer = { storeId: 1, cost: 4, retailCost: 5 };
  const product = { offers: [offer] };
  const real = { ...offer, verdict: "Real" };
  const warning = { ...offer, verdict: "False" };
  const options = { includeGenuine: true };
  assert.deepEqual(getVisibleDiscountFlags(product, [real], options), [real]);
  assert.deepEqual(getVisibleDiscountFlags(product, [real, warning], options), [warning]);
  assert.deepEqual(getVisibleDiscountFlags(product, [
    { ...real, storeId: 2 }, { ...real, cost: 3 }, { ...real, retailCost: 6 }, { ...real, verdict: "Unknown" },
  ], options), []);
});

test("discount warnings only describe visible offers at the displayed prices", () => {
  const offer = { storeId: 2, cost: 6, retailCost: 8 };
  const visibleFlag = { ...offer, verdict: "Exaggerated" };
  const excludedStoreFlag = { ...offer, storeId: 1, verdict: "False" };
  const olderPriceFlag = { ...offer, cost: 5, verdict: "False" };
  const olderRetailPriceFlag = { ...offer, retailCost: 7, verdict: "False" };
  const realDiscount = { ...offer, verdict: "Real" };
  const regularPrice = { storeId: 3, cost: 8, retailCost: 8 };
  const missingStore = { cost: 6, retailCost: 8 };

  assert.deepEqual(
    getVisibleDiscountFlags({ offers: [offer, regularPrice, missingStore] }, [
      { ...regularPrice, verdict: "False" }, { ...missingStore, verdict: "False" },
      excludedStoreFlag, olderPriceFlag, olderRetailPriceFlag, realDiscount, visibleFlag,
    ]),
    [visibleFlag],
  );
});

test("catalog lookups accept only positive 32-bit product IDs", () => {
  for (const id of [1, "12", 2147483647]) assert.equal(isCatalogProductId(id), true);
  for (const id of [null, undefined, "", "invalid", "12|18", 0, -1, 1.5, 2147483648]) {
    assert.equal(isCatalogProductId(id), false);
  }
});
