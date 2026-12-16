import { parseISO } from "date-fns/parseISO";
import { getDiscountPercentage } from "../catalogProducts.js";

const DAY_MS = 86_400_000;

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

// Date.parse truncates the API's fractional seconds to milliseconds.
function fractionalSecond(point) {
  return Number(point.recordedAt.match(/\.\d+/)?.[0] ?? 0);
}

function latestByDay(points) {
  const observations = points
    .map((point) => ({ point, time: Date.parse(point.recordedAt) }))
    .filter(({ point, time }) => Number.isFinite(time) && Number.isFinite(point.cost) && point.cost >= 0)
    .sort((a, b) => a.time - b.time || fractionalSecond(a.point) - fractionalSecond(b.point));

  const days = new Map();
  for (const { point, time } of observations) {
    const day = Math.floor(time / DAY_MS);
    const identity = point.storeId == null ? `name:${point.storeName}` : `id:${point.storeId}`;
    if (!days.has(day)) days.set(day, new Map());
    // Stable sorting keeps the API's price ID order when timestamps tie.
    days.get(day).set(identity, point);
  }
  return days;
}

export function buildPriceHistoryModel(points) {
  const stores = new Map();
  const data = [];
  let previousDay;

  for (const [day, observations] of latestByDay(points)) {
    const row = { recordedAt: new Date(day * DAY_MS).toISOString().slice(0, 10) };
    for (const [identity, point] of observations) {
      if (!stores.has(identity)) {
        const key = `store${stores.size + 1}`;
        stores.set(identity, {
          id: point.storeId ?? point.storeName,
          name: point.storeName,
          key,
          originalKey: `${key}Original`,
          originalRuns: [],
        });
      }

      const store = stores.get(identity);
      row[store.key] = point.cost;
      row[store.originalKey] = getDiscountPercentage(point) > 0 ? point.retailCost : null;
      if (row[store.originalKey] === null) continue;

      // Half-open row ranges can be sliced directly from the chart's points.
      // Both the store and the calendar must be consecutive.
      const run = store.originalRuns.at(-1);
      if (run?.end === data.length && day === previousDay + 1) {
        run.end++;
      } else {
        store.originalRuns.push({ start: data.length, end: data.length + 1 });
      }
    }
    data.push(row);
    previousDay = day;
  }

  return { data, series: [...stores.values()] };
}
