export function positiveId(value) {
  if (typeof value === "string" && /^\d+$/.test(value)) value = Number(value);
  return Number.isInteger(value) && value > 0 && value <= 2_147_483_647 ? value : null;
}

// Index saved snapshots by product and store, preserving the watch ID for mutations.
export function indexWatches(watches) {
  const byItem = new Map();
  for (const watch of watches) {
    const itemId = positiveId(watch.itemId);
    const storeId = positiveId(watch.storeId);
    if (!itemId || !storeId || !positiveId(watch.id)) continue;
    if (!byItem.has(itemId)) byItem.set(itemId, new Map());
    byItem.get(itemId).set(storeId, watch);
  }
  return byItem;
}

// An absent index means membership is unknown. An empty index means the list was loaded.
export function getWatchOffers(product, byItem) {
  const itemId = positiveId(product?.id);
  const stores = byItem?.get(itemId);
  const options = new Map();

  if (itemId) {
    for (const offer of product.offers ?? []) {
      const storeId = positiveId(offer.storeId);
      if (!storeId || options.has(storeId)) continue;
      const watch = byItem ? stores?.get(storeId) ?? null : undefined;
      options.set(storeId, { itemId, storeId, storeName: offer.storeName, offer, watch });
    }
  }

  // Store filters and stale prices can hide an offer that is still editable.
  for (const [storeId, watch] of stores ?? []) {
    if (!options.has(storeId)) {
      options.set(storeId, { itemId, storeId, storeName: watch.storeName, offer: null, watch });
    }
  }

  return {
    offers: [...options.values()],
    watchedStoreCount: byItem ? stores?.size ?? 0 : null,
  };
}
