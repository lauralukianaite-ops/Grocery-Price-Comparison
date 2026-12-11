import { get } from "../../../shared/api/apiClient";

export function getBasketResult(basketId, signal) {
  return get(`/baskets/${encodeURIComponent(basketId)}`, { signal });
}
