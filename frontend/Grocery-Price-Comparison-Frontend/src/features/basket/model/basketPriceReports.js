import { priceReportHistory, priceReportKey } from "../../price-reports/model/priceReportStore.js";

export function getBasketRowStore(store, row) {
  if (store.stops?.length > 1) return store.stops.find((stop) => stop.storeId === row.storeId);
  return store;
}

export function getReportSelection(basket, search) {
  const report = new URLSearchParams(search).get("priceReport");
  if (!report) return null;

  const match = basket.alternatives?.find((store) =>
    store.rows.some((row) => priceReportKey(row.itemId, getBasketRowStore(store, row)?.storeId) === report));
  return match ? { basketId: basket.id, storeId: match.storeId } : null;
}

// Capture the request order before the response arrives, just like catalog reads.
export function beginBasketCountUpdate(signal) {
  const updateCount = priceReportHistory.beginCountUpdate();
  return (basket) => {
    if (!basket || signal?.aborted) return basket;
    for (const store of [basket, ...(basket.alternatives ?? [])]) {
      for (const row of store.rows ?? []) {
        updateCount(row.itemId, getBasketRowStore(store, row)?.storeId, row.priceReportCount);
      }
    }
    return basket;
  };
}
