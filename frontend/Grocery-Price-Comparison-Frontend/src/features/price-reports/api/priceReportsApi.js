import { get, post } from "../../../shared/api/apiClient";

export function getPriceReports(itemId, storeId, signal) {
  return get(`/items/${encodeURIComponent(itemId)}/stores/${encodeURIComponent(storeId)}/price-reports`, { signal });
}

export function submitPriceReport(itemId, storeId, reportedPrice, options) {
  return post(`/items/${encodeURIComponent(itemId)}/price-reports`, { storeId, reportedPrice }, options);
}
