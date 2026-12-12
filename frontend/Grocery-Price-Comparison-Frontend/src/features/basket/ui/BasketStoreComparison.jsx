import { formatPrice } from "../../catalog/productFormatting";

export default function BasketStoreComparison({ result, hasTravel }) {
  if (!Array.isArray(result.alternatives)) return null;

  if (result.alternatives.length === 0) {
    return <p className="text-sm text-muted-foreground">Only one complete basket was found with these settings.</p>;
  }

  const stores = [result, ...result.alternatives];
  const lowestTotalCents = Math.round(result.grandTotal * 100);

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-sm font-semibold">Compare stores</h3>
        <p className="text-xs text-muted-foreground">{hasTravel ? "Includes travel" : "Groceries only"}</p>
      </div>
      <ol className="divide-y divide-border rounded-lg border border-border" role="list">
        {stores.map((store, index) => {
          const differenceCents = Math.round(store.grandTotal * 100) - lowestTotalCents;
          const difference = differenceCents === 0 ? "Same total" : `${formatPrice(differenceCents / 100)} more`;

          return (
            <li
              key={store.storeId}
              className="grid gap-1 px-3 py-2.5 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline sm:gap-x-4"
            >
              <span className="min-w-0 wrap-break-word font-medium">{store.storeName}</span>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 sm:grid sm:grid-cols-[auto_6rem] sm:text-right">
                <span className="whitespace-nowrap font-semibold tabular-nums">{formatPrice(store.grandTotal)}</span>
                <span className="text-xs text-muted-foreground">{index === 0 ? "Lowest total" : difference}</span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
