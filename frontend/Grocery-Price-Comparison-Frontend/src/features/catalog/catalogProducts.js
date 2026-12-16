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

export function getVisibleDiscountFlags(product, flags) {
  return flags.filter(
    (flag) =>
      (flag?.verdict === "False" || flag?.verdict === "Exaggerated") &&
      product.offers.some(
        (offer) =>
          offer.storeId === flag.storeId &&
          offer.cost === flag.cost &&
          offer.retailCost === flag.retailCost,
      ),
  );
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
