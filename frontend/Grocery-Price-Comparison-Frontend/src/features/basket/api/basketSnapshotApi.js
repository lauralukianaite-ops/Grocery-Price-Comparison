import { get } from "../../../shared/api/apiClient";
import { beginBasketCountUpdate } from "../model/basketPriceReports";

export function getBasketResult(basketId, signal) {
  return get(`/baskets/${encodeURIComponent(basketId)}`, { signal }).then(beginBasketCountUpdate(signal));
}
