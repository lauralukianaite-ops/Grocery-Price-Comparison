// The basket API accepts observations on or after UTC midnight, 14 days ago
// (BasketService.FreshnessDays). Historical catalog offers can be older.
export const BASKET_PRICE_FRESHNESS_DAYS = 14;

export function isBasketPriceOutdated(offer, now = new Date()) {
  const recordedAt = Date.parse(offer?.recordedAt);
  if (!Number.isFinite(recordedAt)) return false;
  const cutoff = new Date(now);
  cutoff.setUTCHours(0, 0, 0, 0);
  cutoff.setUTCDate(cutoff.getUTCDate() - BASKET_PRICE_FRESHNESS_DAYS);
  return recordedAt < cutoff.getTime();
}

export function formatBasketPriceDate(offer) {
  const recordedAt = Date.parse(offer?.recordedAt);
  return Number.isFinite(recordedAt)
    ? new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(recordedAt)
    : "Unknown date";
}
