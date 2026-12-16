import { useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { priceReportHistory, priceReportKey } from "../../price-reports/model/priceReportStore";

// Keep the product snapshot used by browser history in sync with all displayed stores.
export function useProductWithReportCounts(product) {
  const counts = useStore(priceReportHistory.store, useShallow((state) =>
    product?.offers?.map((offer) => state[priceReportKey(product.id, offer.storeId)]?.count),
  ));
  if (!counts?.some((count, index) => count != null && count !== product.offers[index].priceReportCount)) {
    return product;
  }

  const offers = product.offers.map((offer, index) =>
    counts[index] == null ? offer : { ...offer, priceReportCount: counts[index] });
  const bestOffer = offers.find((offer) => offer.storeId === product.bestOffer?.storeId) ?? product.bestOffer;
  return { ...product, offers, bestOffer };
}
