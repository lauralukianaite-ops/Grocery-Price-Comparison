import { createStore } from "zustand/vanilla";
import { getPriceReports } from "../api/priceReportsApi.js";

const HISTORY_TIMEOUT_MS = 30_000;
const COUNT_RETENTION_MS = 5 * 60_000;

function isValidId(id) {
  return (typeof id === "number" || typeof id === "string")
    && /^[1-9]\d*$/.test(id) && Number(id) <= 2147483647;
}

export function priceReportKey(itemId, storeId) {
  return isValidId(itemId) && isValidId(storeId) ? `${itemId}:${storeId}` : null;
}

// Only public data is shared. A dialog owns its draft and submission status.
export function createPriceReportStore(loadHistory) {
  const active = new Map();
  const indicators = new Map();
  const store = createStore(() => ({}));
  let version = 0;

  function cacheCount(key, count, revision) {
    const cached = { count, revision };
    store.setState({ [key]: cached });
    if (indicators.has(key)) return;
    const timer = setTimeout(() => {
      if (indicators.has(key) || store.getState()[key] !== cached) return;
      const remaining = { ...store.getState() };
      delete remaining[key];
      store.setState(remaining, true);
    }, COUNT_RETENTION_MS);
    timer.unref?.();
  }

  // Don't revert to an old count from page props while an indicator is visible.
  function retainCount(key) {
    if (!key) return;
    indicators.set(key, (indicators.get(key) ?? 0) + 1);
    return () => {
      const remaining = indicators.get(key) - 1;
      if (remaining > 0) {
        indicators.set(key, remaining);
        return;
      }
      indicators.delete(key);
      const cached = store.getState()[key];
      if (cached && !active.has(key)) cacheCount(key, cached.count, cached.revision);
    };
  }

  // Capture request order before fetching. Never seed the cache from router state
  // or let a delayed catalog page replace a newer dialog result.
  function beginCountUpdate() {
    const revision = ++version;
    return (itemId, storeId, count) => {
      if (!Number.isInteger(count) || count < 0) return;
      const key = priceReportKey(itemId, storeId);
      const cached = store.getState()[key];
      if (cached && !active.has(key) && revision > cached.revision) {
        cacheCount(key, count, revision);
      }
    };
  }

  async function refresh(key) {
    const request = active.get(key);
    if (!request) return;

    request.controller?.abort();
    const controller = new AbortController();
    request.controller = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(HISTORY_TIMEOUT_MS)]);
    const count = store.getState()[key]?.count;
    store.setState({ [key]: { count, isLoading: true } });
    try {
      const reports = await loadHistory(request.itemId, request.storeId, signal);
      signal.throwIfAborted();
      if (!Array.isArray(reports) || reports.some((row) => row?.storeId !== request.storeId)) {
        throw new Error("Invalid price report history.");
      }
      store.setState({ [key]: { count: reports.length, reports, isLoading: false } });
    } catch (error) {
      if (!controller.signal.aborted) store.setState({ [key]: { count, error, isLoading: false } });
    }
  }

  function watch(itemId, storeId) {
    const key = priceReportKey(itemId, storeId);
    if (!key) return;

    let request = active.get(key);
    if (!request) {
      request = { itemId: Number(itemId), storeId: Number(storeId), readers: 0 };
      active.set(key, request);
    }
    request.readers += 1;
    if (request.readers === 1) refresh(key);

    return () => {
      request.readers -= 1;
      if (request.readers > 0) return;
      active.delete(key);
      request.controller.abort();
      // Reopen with fresh history, retaining just the count for other indicators.
      cacheCount(key, store.getState()[key]?.count, ++version);
    };
  }

  function refreshAfterSubmission(key) {
    const request = active.get(key);
    if (!request) return;

    // Keep one reader until the new count arrives, even if the dialog closes first.
    const release = watch(request.itemId, request.storeId);
    return refresh(key).finally(release);
  }

  return { store, watch, refresh, refreshAfterSubmission, beginCountUpdate, retainCount };
}

export const priceReportHistory = createPriceReportStore(getPriceReports);
