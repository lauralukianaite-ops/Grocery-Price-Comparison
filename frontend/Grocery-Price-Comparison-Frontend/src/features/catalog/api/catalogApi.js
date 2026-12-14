import { get } from "../../../shared/api/apiClient";
import { priceReportHistory } from "../../price-reports/model/priceReportStore.js";
import { getBestOffer } from "../catalogProducts";
import { CATALOG_PAGE_SIZE } from "../catalogConstants";
import { DEFAULT_CATALOG_STATE } from "../catalogSearchParams";

function normalizeOffer(price) {
  return {
    storeId: price.storeId ?? price.store?.id,
    storeName: price.storeName ?? price.store?.name ?? "Unknown store",
    priceReportCount: price.priceReportCount ?? null,
    cost: Number(price.cost),
    retailCost:
      price.retailCost === null || price.retailCost === undefined
        ? null
        : Number(price.retailCost),
    recordedAt: price.recordedAt ?? null,
  };
}

function normalizePriceHistoryPoint(point) {
  return {
    storeId: point.storeId ?? point.store?.id,
    storeName: point.storeName ?? point.store?.name ?? "Unknown store",
    cost: Number(point.cost ?? point.price),
    recordedAt: point.recordedAt ?? point.date ?? point.timestamp ?? null,
  };
}

function normalizeProduct(item) {
  const offers = (item.offers ?? item.prices ?? [])
    .map(normalizeOffer)
    .filter((offer) => Number.isFinite(offer.cost));
  const bestOffer = getBestOffer(offers);
  return {
    id: item.id,
    name: item.name,
    imageUrl: item.imageUrl ?? null,
    offers,
    bestOffer,
    lastUpdated: offers.reduce((latest, offer) => {
      if (!offer.recordedAt) return latest;
      return !latest || offer.recordedAt > latest ? offer.recordedAt : latest;
    }, null),
  };
}

function getResponseItems(response) {
  return Array.isArray(response) ? response : (response?.items ?? []);
}

function updateReportCounts(items, updateCount, signal) {
  if (signal?.aborted) return;
  for (const item of items) {
    for (const offer of item.offers) updateCount(item.id, offer.storeId, offer.priceReportCount);
  }
}

export async function getStores(signal) {
  const response = await get("/items/stores", { signal });
  return Array.isArray(response) ? response : [];
}

export async function getCatalog(
  {
    page = 1,
    pageSize = CATALOG_PAGE_SIZE,
    query = "",
    store = "",
    storeIds = "",
    sort = DEFAULT_CATALOG_STATE.sort,
    minPrice = "",
    maxPrice = "",
    discountedOnly = false,
  },
  signal,
) {
  const searchParams = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
    sort,
  });

  if (query.trim()) {
    searchParams.set("query", query.trim());
  }

  if (store.trim()) {
    searchParams.set("store", store.trim());
  }

  if (storeIds) {
    searchParams.set("storeIds", storeIds);
  }
  if (minPrice !== "") {
    searchParams.set("minPrice", minPrice);
  }
  if (maxPrice !== "") {
    searchParams.set("maxPrice", maxPrice);
  }
  if (discountedOnly) {
    searchParams.set("discountedOnly", "true");
  }

  const updateCount = priceReportHistory.beginCountUpdate();
  const response = await get(`/items?${searchParams.toString()}`, { signal });
  const items = getResponseItems(response).map(normalizeProduct);
  updateReportCounts(items, updateCount, signal);

  return {
    items,
    totalCount: Array.isArray(response)
      ? response.length
      : (response?.totalCount ?? items.length),
    page: Array.isArray(response) ? page : (response?.page ?? page),
    pageSize: Array.isArray(response)
      ? pageSize
      : (response?.pageSize ?? pageSize),
  };
}

export async function getProductsByIds(productIds, signal) {
  const normalizedIds = [...new Set(productIds.map(String))];

  if (normalizedIds.length === 0) {
    return [];
  }

  const searchParams = new URLSearchParams({ ids: normalizedIds.join(",") });
  const updateCount = priceReportHistory.beginCountUpdate();
  const response = await get(`/items?${searchParams.toString()}`, { signal });
  const requestedIds = new Set(normalizedIds);

  const products = getResponseItems(response)
    .map(normalizeProduct)
    .filter((product) => requestedIds.has(String(product.id)));
  updateReportCounts(products, updateCount, signal);
  return products;
}

export async function searchItems(itemName, threshold, signal) {
  const searchParams = new URLSearchParams();

  if (threshold !== undefined) {
    searchParams.set("threshold", threshold);
  }

  const queryString = searchParams.toString();
  const response = await get(
    `/items/search/${encodeURIComponent(itemName)}${
      queryString ? `?${queryString}` : ""
    }`,
    { signal },
  );

  return response.similarItems;
}

export async function getItemPriceHistory(itemId, signal) {
  const points = await get(`/items/${encodeURIComponent(String(itemId))}/price-history`, { signal });
  return points.map(normalizePriceHistoryPoint)
    .filter((point) => Number.isFinite(point.cost) && Boolean(point.recordedAt));
}

export function getItemDiscountChecks(itemIds, signal) {
  const params = new URLSearchParams();
  itemIds.forEach((id) => params.append("ids", id));
  return get(`/items/discount-check?${params}`, { signal });
}
