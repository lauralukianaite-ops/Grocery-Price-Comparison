import { parseISO } from "date-fns/parseISO";

// Sample dates are calendar days. Live timestamps need an explicit time zone.
const HISTORY_DATE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/;

function parseAmount(value) {
  if (typeof value === "string") {
    const decimal = value.trim();
    if (!/^\d+(?:\.\d+)?$/.test(decimal)) return null;
    value = Number(decimal);
  }
  return Number.isFinite(value) && value >= 0 ? value : null;
}

export function normalizePriceHistory(points) {
  if (!Array.isArray(points)) throw new TypeError("Expected an array of price history points.");

  const history = [];
  for (const point of points) {
    const cost = parseAmount(point?.cost ?? point?.price);
    if (cost === null) continue;

    const recordedAt = point.recordedAt ?? point.date ?? point.timestamp;
    if (typeof recordedAt !== "string" || !HISTORY_DATE.test(recordedAt)) continue;
    if (Number.isNaN(parseISO(recordedAt).getTime())) continue;

    history.push({
      storeId: point.storeId ?? point.store?.id,
      storeName: point.storeName ?? point.store?.name ?? "Unknown store",
      cost,
      retailCost: parseAmount(point.retailCost),
      recordedAt,
    });
  }
  return history;
}
