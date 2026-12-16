import { useCallback, useEffect } from "react";
import { useStore } from "zustand";
import { priceReportHistory as history, priceReportKey } from "./priceReportStore.js";

export function usePriceReports({ itemId, storeId, priceReportCount, open = false }) {
  const key = priceReportKey(itemId, storeId);
  const entry = useStore(history.store, (state) => state[key]);
  const enabled = open && key !== null;

  useEffect(() => history.retainCount(key), [key]);

  useEffect(() => {
    if (enabled) return history.watch(itemId, storeId);
  }, [enabled, itemId, storeId]);

  const refresh = useCallback(() => {
    if (enabled) return history.refresh(key);
  }, [enabled, key]);

  return {
    count: key ? entry?.count ?? priceReportCount ?? null : null,
    reports: enabled ? entry?.reports : undefined,
    error: enabled ? entry?.error : undefined,
    isLoading: enabled && (entry?.isLoading ?? true),
    refresh,
    refreshAfterSubmission: () => history.refreshAfterSubmission(key),
  };
}
