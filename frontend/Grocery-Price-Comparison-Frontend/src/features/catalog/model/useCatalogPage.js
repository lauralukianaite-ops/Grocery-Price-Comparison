import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import {
  buildCatalogSearchParams,
  DEFAULT_CATALOG_FILTERS,
  getCatalogSort,
  parseCatalogSearchParams,
} from "../catalogSearchParams";
import { CATALOG_PAGE_SIZE } from "../catalogConstants";
import { useProducts } from "./useProducts";
import { useStores } from "./useStores";

export function useCatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const catalogState = parseCatalogSearchParams(searchParams);
  const { page, store, storeIds, minPrice, maxPrice, discountedOnly } = catalogState;
  const storeRequest = useStores();
  const { items, totalCount, isLoading, error, retry } = useProducts({
    ...catalogState,
    pageSize: CATALOG_PAGE_SIZE,
  });

  const availableStores = storeRequest.stores;
  const pageCount = Math.max(1, Math.ceil(totalCount / CATALOG_PAGE_SIZE));

  // Existing store-name bookmarks still show their selected checkbox.
  const legacyStore = availableStores.find((option) =>
    option.name.toLocaleLowerCase() === store.trim().toLocaleLowerCase(),
  );
  const selectedStoreIds = storeIds || (legacyStore ? String(legacyStore.id) : "");

  useEffect(() => {
    const canonicalSearchParams = buildCatalogSearchParams(
      searchParams,
      parseCatalogSearchParams(searchParams),
    );
    if (canonicalSearchParams.toString() !== searchParams.toString()) {
      setSearchParams(canonicalSearchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (!isLoading && !error && page > pageCount) {
      setSearchParams(
        (currentSearchParams) => buildCatalogSearchParams(currentSearchParams, {
          ...parseCatalogSearchParams(currentSearchParams),
          page: pageCount,
        }),
        { replace: true },
      );
    }
  }, [isLoading, error, page, pageCount, setSearchParams]);

  function updateCatalogState(updates, navigationOptions) {
    setSearchParams(
      (currentSearchParams) => {
        const state = { ...parseCatalogSearchParams(currentSearchParams), ...updates };
        // Only a sort explicitly chosen in the URL should carry over to a new query.
        state.sort = getCatalogSort(state.query, updates.sort ?? currentSearchParams.get("sort"));
        return buildCatalogSearchParams(currentSearchParams, state);
      },
      navigationOptions,
    );
  }

  function updateQuery(query) {
    updateCatalogState({ query, page: 1 }, { replace: true });
  }

  function updateSort(sort) {
    updateCatalogState({ sort, page: 1 });
  }

  function updateFilters(filters) {
    // Checkbox selections replace the legacy store-name filter.
    const storeUpdates = filters.storeIds === undefined ? {} : { store: "" };
    updateCatalogState({ ...storeUpdates, ...filters, page: 1 });
  }

  function clearFilters() {
    updateFilters(DEFAULT_CATALOG_FILTERS);
  }

  function clearSearchAndFilters() {
    updateCatalogState({ ...DEFAULT_CATALOG_FILTERS, query: "", page: 1 });
  }

  function changePage(nextPage) {
    updateCatalogState({ page: Math.min(Math.max(nextPage, 1), pageCount) });
  }

  function retryCatalog() {
    retry();
    if (storeRequest.error) storeRequest.retry();
  }

  return {
    ...catalogState,
    pageCount,
    availableStores,
    selectedStoreIds,
    isLoadingStores: storeRequest.isLoading && availableStores.length === 0,
    storesError: storeRequest.error,
    retryStores: storeRequest.retry,
    hasActiveFilters: Boolean(store || storeIds || minPrice || maxPrice || discountedOnly),
    items,
    totalCount,
    isLoading,
    error,
    retry: retryCatalog,
    updateQuery,
    updateSort,
    updateFilters,
    clearFilters,
    clearSearchAndFilters,
    changePage,
  };
}
