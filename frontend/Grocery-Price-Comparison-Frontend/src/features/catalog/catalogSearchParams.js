import { CATALOG_SORT_OPTIONS } from "./catalogConstants.js";

export const DEFAULT_CATALOG_FILTERS = Object.freeze({
  store: "",
  storeIds: "",
  minPrice: "",
  maxPrice: "",
  discountedOnly: false,
});

export const DEFAULT_CATALOG_STATE = Object.freeze({
  page: 1,
  query: "",
  sort: "discount-high",
  ...DEFAULT_CATALOG_FILTERS,
});

export function getCatalogSort(query, requestedSort) {
  const option = CATALOG_SORT_OPTIONS.find(({ value }) => value === requestedSort);
  if (option && (!option.requiresSearch || query.trim())) return option.value;
  return query.trim() ? "relevance" : DEFAULT_CATALOG_STATE.sort;
}

function parsePage(value) {
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? page : DEFAULT_CATALOG_STATE.page;
}

function parsePrice(value) {
  if (!value?.trim()) return "";

  const price = Number(value);
  return Number.isFinite(price) && price >= 0 ? String(price) : "";
}

export function parseSelectedStores(value = "") {
  const storeIds = value.split(",").map((storeId) => storeId.trim()).filter(Boolean);
  return [...new Set(storeIds)].sort();
}

export function parseCatalogSearchParams(searchParams) {
  const query = searchParams.get("q") ?? "";
  const requestedSort = searchParams.get("sort");
  const sort = getCatalogSort(query, requestedSort);

  return {
    page: parsePage(searchParams.get("page")),
    query,
    store: searchParams.get("store") ?? "",
    storeIds: parseSelectedStores(searchParams.get("stores") ?? "").join(","),
    sort,
    // Relevance follows the query. A manual sort persists even when it matches the browsing default.
    hasSortOverride: requestedSort === sort && sort !== "relevance",
    minPrice: parsePrice(searchParams.get("minPrice")),
    maxPrice: parsePrice(searchParams.get("maxPrice")),
    discountedOnly: searchParams.get("deals") === "1",
  };
}

export function buildCatalogSearchParams(currentSearchParams, catalogState) {
  const nextSearchParams = new URLSearchParams(currentSearchParams);
  const parameters = {
    q: catalogState.query,
    store: catalogState.store.trim(),
    stores: catalogState.storeIds,
    sort: catalogState.hasSortOverride ? catalogState.sort : "",
    page: catalogState.page === DEFAULT_CATALOG_STATE.page ? "" : String(catalogState.page),
    minPrice: catalogState.minPrice,
    maxPrice: catalogState.maxPrice,
    deals: catalogState.discountedOnly ? "1" : "",
  };

  for (const [name, value] of Object.entries(parameters)) {
    if (value) {
      nextSearchParams.set(name, value);
    } else {
      nextSearchParams.delete(name);
    }
  }

  return nextSearchParams;
}
