import { get, post } from "../../../shared/api/apiClient.js";
import { InvalidReportedPriceError, parseReportedPrice } from "../model/priceReportSubmission.js";

export function getPriceReports(itemId, storeId, signal) {
  return get(`/items/${encodeURIComponent(itemId)}/stores/${encodeURIComponent(storeId)}/price-reports`, { signal });
}

export async function submitPriceReport(itemId, storeId, price, options) {
  const reportedPrice = parseReportedPrice(price);
  if (reportedPrice === null) throw new InvalidReportedPriceError();
  return post(`/items/${encodeURIComponent(itemId)}/price-reports`, { storeId, reportedPrice }, options);
}
