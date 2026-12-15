import { get as requestJson } from "../../../shared/api/apiClient";
import { beginBasketCountUpdate } from "../model/basketPriceReports";

export const BASKET_CATALOG_UNAVAILABLE = "urn:pricebasket:basket-catalog-unavailable";

export function getBasketReadiness(signal) {
  return requestJson("/baskets/readiness", { signal });
}

export function calculateBasket(request, signal) {
  return requestJson("/baskets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  }).then(beginBasketCountUpdate(signal)).catch((error) => {
    if (error.status !== 422) throw error;

    throw new Error(
      "No complete basket found. Try broader matching, changing the items, or adjusting travel settings.",
      { cause: error },
    );
  });
}
