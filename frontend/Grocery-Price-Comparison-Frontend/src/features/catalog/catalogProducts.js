export function isCatalogProductId(id) {
  return (typeof id === "string" || typeof id === "number")
    && /^[1-9]\d*$/.test(id) && Number(id) <= 2147483647;
}

export function getDiscountPercentage(offer) {
  const hasDiscount = offer?.retailCost > 0 && offer.retailCost > offer.cost;
  return hasDiscount ? ((offer.retailCost - offer.cost) / offer.retailCost) * 100 : 0;
}

export function getProductDiscountPercentage(product) {
  return Math.max(0, ...product.offers.map(getDiscountPercentage));
}

function canCheckDiscount(offer) {
  return Number.isInteger(offer?.storeId) && offer.storeId > 0 &&
    Number.isFinite(offer.cost) && Number.isFinite(offer.retailCost) &&
    getDiscountPercentage(offer) > 0;
}

export function getDiscountCheckBatch(products) {
  const productsById = new Map();
  for (const product of products) {
    if (!product || !/^[1-9]\d*$/.test(product.id)) continue;
    if (product.offers.some(canCheckDiscount)) productsById.set(String(product.id), product);
  }

  // Only a change to an advertised offer should invalidate the batch, regardless of display order.
  const ids = [...productsById.keys()].sort();
  const offers = ids.map((id) => productsById.get(id).offers
    .filter(canCheckDiscount)
    .sort((a, b) => a.storeId - b.storeId)
    .map(({ storeId, cost, retailCost, recordedAt }) => [storeId, cost, retailCost, recordedAt]));
  return { productsById, idsKey: ids.join(","), offersKey: JSON.stringify(offers) };
}

export function getVisibleDiscountFlags(product, flags, { includeGenuine = false } = {}) {
  const visible = [];
  for (const offer of product.offers) {
    if (!canCheckDiscount(offer)) continue;
    const matches = flags.filter((flag) =>
      flag?.storeId === offer.storeId && flag.cost === offer.cost && flag.retailCost === offer.retailCost);
    // Keep a warning if the response contains conflicting verdicts for the same offer.
    const flag = matches.find((item) => item.verdict === "False")
      ?? matches.find((item) => item.verdict === "Exaggerated")
      ?? (includeGenuine && matches.find((item) => item.verdict === "Real"));
    if (flag) visible.push(flag);
  }
  return visible;
}

export function getBestOffer(offers) {
  return offers.reduce((bestOffer, offer) => {
    if (!bestOffer || offer.cost < bestOffer.cost) return offer;
    if (offer.cost === bestOffer.cost && offer.storeId < bestOffer.storeId) return offer;
    return bestOffer;
  }, null);
}

function compareByName(left, right) {
  return left.name.localeCompare(right.name) || String(left.id).localeCompare(String(right.id));
}

export function compareCatalogProducts(left, right, sort) {
  // The API ranks search matches before paging. Keep that order.
  if (sort === "relevance") return 0;
  if (sort === "name") return compareByName(left, right);
  if (sort === "name-desc") {
    return right.name.localeCompare(left.name) || String(left.id).localeCompare(String(right.id));
  }

  const leftPrice = left.bestOffer?.cost;
  const rightPrice = right.bestOffer?.cost;
  if (leftPrice == null || rightPrice == null) {
    return Number(leftPrice == null) - Number(rightPrice == null) || compareByName(left, right);
  }

  const priceDifference = leftPrice - rightPrice;
  if (sort === "price-low") return priceDifference || compareByName(left, right);
  if (sort === "price-high") return -priceDifference || compareByName(left, right);

  const discountDifference =
    getProductDiscountPercentage(left) - getProductDiscountPercentage(right);
  const discountOrder = sort === "discount-low" ? discountDifference : -discountDifference;
  return discountOrder || priceDifference || compareByName(left, right);
}
