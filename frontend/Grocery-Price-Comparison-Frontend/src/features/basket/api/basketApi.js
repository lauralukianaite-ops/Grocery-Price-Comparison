import { get as requestJson } from "../../../shared/api/apiClient";

export function calculateBasket(request, signal) {
  return requestJson("/baskets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
}
