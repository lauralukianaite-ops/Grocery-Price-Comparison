import { useState } from "react";

export function getSelectedBasketStore(result, selection) {
  if (!result || !selection || selection.basketId !== result.id) return result;

  return result.alternatives?.find((store) => store.storeId === selection.storeId) ?? result;
}

export function useBasketStoreSelection(result) {
  const [selection, setSelection] = useState(null);

  return {
    selectedStore: getSelectedBasketStore(result, selection),
    onSelectStore: (storeId) => setSelection({ basketId: result.id, storeId }),
  };
}
