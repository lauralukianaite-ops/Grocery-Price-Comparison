import { useEffect, useRef, useState } from "react";
import { BASKET_CATALOG_UNAVAILABLE, calculateBasket, getBasketReadiness } from "../api/basketApi";
import { getTravelRequest } from "./basketTravel";

const CALCULATION_TIMEOUT_MS = 30_000;
const READINESS_TIMEOUT_MS = 60_000;
const READINESS_POLL_INTERVAL_MS = 3_000;
const CATALOG_UNAVAILABLE_MESSAGE = "Basket calculation is temporarily unavailable. Please try again.";

function toBasketRequest(items, excludedProductIds, maximumStores, travel, location) {
  const requestItems = items.map(({ productId, quantity }) => ({
    itemId: /^\d+$/.test(productId) ? Number(productId) : null,
    quantity,
  }));
  if (requestItems.some(({ itemId }) => !Number.isInteger(itemId) || itemId < 1 || itemId > 2147483647)) {
    throw new Error("Remove sample or invalid products before calculating the basket.");
  }
  return {
    items: requestItems,
    bannedIds: excludedProductIds,
    maximumStores,
    ...getTravelRequest(travel, location),
  };
}

export function useBasketCalculation({ items, travel, location, maximumStores, onExclusionsChange }) {
  const key = JSON.stringify([items, travel, location, maximumStores]);
  const [state, setState] = useState({ key, status: "idle" });
  const pendingRequest = useRef(null);

  const current = state.key === key ? state : { key, status: "idle" };
  if (state !== current) setState(current);
  const isPreparing = current.status === "preparing";

  useEffect(() => () => {
    const request = pendingRequest.current;
    if (request?.key === key) request.controller.abort();
  }, [key]);

  useEffect(() => {
    if (!isPreparing) return;

    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(READINESS_TIMEOUT_MS)]);
    let timer;

    async function checkReadiness() {
      try {
        const catalog = await getBasketReadiness(signal);
        signal.throwIfAborted();
        if (catalog.isReady) {
          setState({ key, status: "catalogReady" });
        } else if (catalog.phase) {
          setState({ key, status: "preparing", catalog });
          timer = setTimeout(checkReadiness, READINESS_POLL_INTERVAL_MS);
        } else {
          setState({ key, status: "error", error: CATALOG_UNAVAILABLE_MESSAGE });
        }
      } catch {
        if (!controller.signal.aborted) {
          setState({ key, status: "error", error: CATALOG_UNAVAILABLE_MESSAGE });
        }
      }
    }

    checkReadiness();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isPreparing, key]);

  async function calculate(excludedProductIds) {
    const pending = pendingRequest.current;
    if (pending?.key === key && !pending.controller.signal.aborted) return;
    pending?.controller.abort();

    let request;
    try {
      request = toBasketRequest(items, excludedProductIds, maximumStores, travel, location);
    } catch (error) {
      setState({ key, status: "error", error: error.message });
      return;
    }

    const controller = new AbortController();
    const timeout = AbortSignal.timeout(CALCULATION_TIMEOUT_MS);
    const signal = AbortSignal.any([controller.signal, timeout]);
    pendingRequest.current = { controller, key };
    setState({ key, status: "loading" });
    onExclusionsChange(excludedProductIds);
    try {
      const result = await calculateBasket(request, signal);
      signal.throwIfAborted();
      setState({ key, status: "ready", result });
    } catch (error) {
      if (!controller.signal.aborted) {
        if (!timeout.aborted && error.problemType === BASKET_CATALOG_UNAVAILABLE) {
          setState({ key, status: "preparing" });
        } else {
          const message = timeout.aborted
            ? "Basket calculation took too long. Please try again."
            : error.message || "Could not calculate the basket.";
          setState({ key, status: "error", error: message });
        }
      }
    } finally {
      if (pendingRequest.current?.controller === controller) pendingRequest.current = null;
    }
  }

  return {
    calculate, result: current.result, error: current.error, isLoading: current.status === "loading",
    isPreparing, catalog: current.catalog, catalogReady: current.status === "catalogReady",
  };
}
