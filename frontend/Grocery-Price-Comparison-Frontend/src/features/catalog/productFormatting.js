const priceFormatter = new Intl.NumberFormat("lt-LT", {
  style: "currency",
  currency: "EUR",
});

const dateFormatter = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
});

export function formatPrice(price) {
  if (price == null || price === "") return "—";
  const amount = Number(price);
  return Number.isFinite(amount) ? priceFormatter.format(amount) : "—";
}

export function formatDiscountPercentage(percentage) {
  return percentage < 1 ? "<1% off" : `−${Math.round(percentage)}%`;
}

export function formatDiscountVerdict(verdict) {
  switch (verdict) {
    case "Real": return "Genuine discount";
    case "Exaggerated": return "Exaggerated discount";
    case "False": return "False discount";
    default: return null;
  }
}

export function formatUpdatedAt(value) {
  if (!value) return "Update time unavailable";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Update time unavailable"
    : `Updated ${dateFormatter.format(date)}`;
}
