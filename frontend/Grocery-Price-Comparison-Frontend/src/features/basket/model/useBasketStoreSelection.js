import { useState } from "react";

export function getSelectedBasketStore(result, selection) {
  if (!result || !selection || selection.basketId !== result.id) return result;

  return result.alternatives?.find((store) => store.storeId === selection.storeId) ?? result;
}

export function useBasketStoreSelection(result, initialSelection = null) {
  const [selection, setSelection] = useState(initialSelection);

  return {
    selectedStore: getSelectedBasketStore(result, selection),
    onSelectStore: (storeId) => setSelection({ basketId: result.id, storeId }),
  };
}
