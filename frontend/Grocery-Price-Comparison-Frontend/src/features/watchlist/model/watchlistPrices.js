import { parseISO } from "date-fns/parseISO";

const DAY_MS = 86_400_000;
const FRESHNESS_DAYS = 14;
const MAX_TARGET_PRICE = 99_999_999.99;
const OFFER_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

export function parseTargetPrice(input) {
  if (typeof input !== "string") return { error: "invalid-format" };
  const text = input.trim();
  if (!text) return { value: null };
  if (!/^-?\d+(?:[.,]\d+)?$/.test(text)) return { error: "invalid-format" };

  const normalized = text.replace(",", ".");
  const value = Number(normalized);
  if (value <= 0) return { error: "non-positive" };
  if (normalized.split(".")[1]?.length > 2) return { error: "too-many-decimals" };
  if (value > MAX_TARGET_PRICE) return { error: "above-maximum" };
  return { value };
}

function utcMidnight(now) {
  return Math.floor(now / DAY_MS) * DAY_MS;
}

// Watch DTOs contain no observation time. Only trust the server's price for the day requested.
export function snapshotWatch(watch, requestedAt = Date.now()) {
  return { ...watch, priceValidUntil: utcMidnight(requestedAt) + DAY_MS };
}

function freshOfferPrice(offer, now) {
  // Partial ISO dates and local times cannot establish the API's UTC observation time.
  if (!Number.isFinite(offer?.cost) || !OFFER_TIMESTAMP.test(offer.recordedAt)) return null;
  const recordedAt = parseISO(offer.recordedAt).getTime();
  const cutoff = utcMidnight(now) - FRESHNESS_DAYS * DAY_MS;
  return recordedAt >= cutoff ? offer.cost : null;
}

export function resolveWatchPrice({ watch, offer }, targetPrice = watch?.targetPrice, now = Date.now()) {
  if (watch === undefined) return { currentPrice: null, status: "membership-unknown" };
  if (watch && (!Number.isFinite(watch.priceValidUntil) || now >= watch.priceValidUntil)) {
    return { currentPrice: null, status: "refresh-required" };
  }

  const currentPrice = watch ? watch.currentPrice : freshOfferPrice(offer, now);
  if (!Number.isFinite(currentPrice)) return { currentPrice: null, status: "unavailable" };
  if (targetPrice == null) return { currentPrice, status: "tracking-only" };
  return { currentPrice, status: currentPrice <= targetPrice ? "target-met" : "above-target" };
}
