import { useEffect, useRef, useState } from "react";
import { BASKET_CATALOG_UNAVAILABLE, calculateBasket, getBasketReadiness } from "../api/basketApi";
import { getTravelRequest } from "./basketTravel";

const CALCULATION_TIMEOUT_MS = 30_000;
const READINESS_TIMEOUT_MS = 60_000;
const READINESS_POLL_INTERVAL_MS = 3_000;
const RETRYABLE_READINESS_STATUSES = new Set([408, 429, 500, 502, 503, 504]);
const CATALOG_UNAVAILABLE_MESSAGE = "Basket calculation is temporarily unavailable. Please try again.";

function toBasketRequest({ items, excludedProductIds, travel, location, strictness }) {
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
    strictness,
    ...getTravelRequest(travel, location),
  };
}

export function useBasketCalculation({ items, travel, location, maximumStores, strictness = "normal", onExclusionsChange }) {
  const key = JSON.stringify([items, travel, location, maximumStores, strictness]);
  const [state, setState] = useState({ key, status: "idle", hasCalculated: false });
  const pendingRequest = useRef(null);

  const { hasCalculated } = state;
  const current = state.key === key ? state : { key, status: "idle", hasCalculated };
  if (state !== current) setState(current);
  const isPreparing = current.status === "preparing";

  useEffect(() => () => {
    const request = pendingRequest.current;
    if (request?.key === key) request.controller.abort();
  }, [key]);

  useEffect(() => {
    if (!isPreparing) return;

    const controller = new AbortController();
    const { signal } = controller;
    let pollTimer;
    const deadline = setTimeout(showUnavailable, READINESS_TIMEOUT_MS);

    function stopPolling() {
      clearTimeout(pollTimer);
      clearTimeout(deadline);
      controller.abort();
    }

    function updateReadiness(nextState) {
      setState((previous) => previous.key === key && previous.status === "preparing"
        ? { key, hasCalculated: previous.hasCalculated, ...nextState }
        : previous);
    }

    function finish(nextState) {
      stopPolling();
      updateReadiness(nextState);
    }

    function showUnavailable() {
      finish({ status: "error", error: CATALOG_UNAVAILABLE_MESSAGE });
    }

    async function checkReadiness() {
      try {
        const catalog = await getBasketReadiness(signal);
        if (signal.aborted) return;
        if (catalog?.isReady) {
          finish({ status: "catalogReady" });
          return;
        }
        if (!catalog?.phase) {
          showUnavailable();
          return;
        }
        updateReadiness({ status: "preparing", catalog });
      } catch (error) {
        if (signal.aborted) return;
        if (!(error instanceof TypeError) && !RETRYABLE_READINESS_STATUSES.has(error?.status)) {
          showUnavailable();
          return;
        }
      }
      pollTimer = setTimeout(checkReadiness, READINESS_POLL_INTERVAL_MS);
    }

    checkReadiness();
    return stopPolling;
  }, [isPreparing, key]);

  async function calculate(excludedProductIds) {
    const pending = pendingRequest.current;
    if (pending?.key === key && !pending.controller.signal.aborted) return;
    pending?.controller.abort();

    let request;
    try {
      request = toBasketRequest({ items, excludedProductIds, travel, location, strictness });
    } catch (error) {
      setState({ key, status: "error", error: error.message, hasCalculated });
      return;
    }

    const controller = new AbortController();
    const timeout = AbortSignal.timeout(CALCULATION_TIMEOUT_MS);
    const signal = AbortSignal.any([controller.signal, timeout]);
    pendingRequest.current = { controller, key };
    setState({ key, status: "loading", hasCalculated });
    onExclusionsChange(excludedProductIds);
    try {
      const result = await calculateBasket(request, signal);
      signal.throwIfAborted();
      setState((previous) => previous.key === key
        ? { key, status: "ready", result, hasCalculated: true }
        : previous);
    } catch (error) {
      if (!controller.signal.aborted) {
        const nextState = !timeout.aborted && error.problemType === BASKET_CATALOG_UNAVAILABLE
          ? { status: "preparing" }
          : {
            status: "error",
            error: timeout.aborted ? "Basket calculation took too long. Please try again."
              : error.message || "Could not calculate the basket.",
          };
        setState((previous) => previous.key === key
          ? { key, hasCalculated: previous.hasCalculated, ...nextState }
          : previous);
      }
    } finally {
      if (pendingRequest.current?.controller === controller) pendingRequest.current = null;
    }
  }

  return {
    calculate,
    result: current.result,
    error: current.error,
    isLoading: current.status === "loading",
    isPreparing,
    catalog: current.catalog,
    catalogReady: current.status === "catalogReady",
    hasCalculated,
    needsRecalculation: hasCalculated && current.status === "idle",
  };
}
