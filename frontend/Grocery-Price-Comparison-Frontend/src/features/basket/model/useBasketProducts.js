import { useCallback, useEffect, useMemo, useState } from "react";
import { getProductsByIds } from "../../catalog/api/catalogApi";
import { isCatalogProductId } from "../../catalog/catalogProducts";

export function useBasketProducts(items) {
  const [requestVersion, setRequestVersion] = useState(0);
  // Keep unavailable items removable without sending invalid IDs to the catalog.
  const idsKey = items.map((item) => item.productId).filter(isCatalogProductId).join("|");
  const requestKey = `${idsKey}:${requestVersion}`;
  const [requestState, setRequestState] = useState({
    key: "",
    products: [],
    error: "",
  });

  const retry = useCallback(() => {
    setRequestVersion((current) => current + 1);
  }, []);

  useEffect(() => {
    if (!idsKey) {
      return undefined;
    }

    const controller = new AbortController();

    getProductsByIds(idsKey.split("|"), controller.signal)
      .then((products) => {
        setRequestState({ key: requestKey, products, error: "" });
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") {
          setRequestState({
            key: requestKey,
            products: [],
            error: requestError.message,
          });
        }
      });

    return () => controller.abort();
  }, [requestKey, idsKey]);

  const hasCurrentResponse = requestState.key === requestKey;
  const error = hasCurrentResponse ? requestState.error : "";
  const isLoading = Boolean(idsKey) && !hasCurrentResponse;

  const productsById = useMemo(
    () => new Map(requestState.products.map((product) => [String(product.id), product])),
    [requestState.products],
  );
  const lines = !hasCurrentResponse ? [] : items.flatMap((item) => {
    const product = productsById.get(item.productId);
    return product ? [{ ...item, product }] : [];
  });

  return {
    lines,
    unavailableProductCount: items.length - lines.length,
    isLoading,
    error,
    retry,
  };
}
