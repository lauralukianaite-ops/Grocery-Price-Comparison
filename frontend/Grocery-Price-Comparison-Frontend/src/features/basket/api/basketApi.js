import { get as requestJson } from "../../../shared/api/apiClient";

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
  });
}
