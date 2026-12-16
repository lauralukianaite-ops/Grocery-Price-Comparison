import { ArrowDownRight, Bookmark, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, buttonVariants } from "../../../components/ui/button";
import { Skeleton } from "../../../components/ui/skeleton";
import { cn } from "../../../lib/utils";
import { APP_ROUTES, getProductRoute } from "../../../router/routes";
import ApiErrorState from "../../../shared/ui/ApiErrorState";
import { formatPrice } from "../../catalog/productFormatting";
import { useWatchlist } from "../model/useWatchlistSession";
import { resolveWatchPrice } from "../model/watchlistPrices";

const columns = "min-[821px]:grid-cols-[minmax(0,1fr)_10rem_9rem_9rem] min-[821px]:items-center min-[821px]:gap-4";
const statusLabels = {
  "target-met": "Target met",
  "above-target": "Above target",
  "tracking-only": "Tracking only",
  unavailable: "No recent price",
  "refresh-required": "Refresh needed",
};

function WatchRow({ watch, price }) {
  const { currentPrice, status } = price;
  const met = status === "target-met";
  return (
    <li className={cn("grid grid-cols-2 gap-3 p-4 sm:px-6 min-[821px]:py-5", columns)}>
      <div className="col-span-2 min-w-0 [overflow-wrap:anywhere] min-[821px]:col-span-1">
        <Link to={getProductRoute(watch.itemId)}
          className="-mt-3 -mb-1.5 inline-flex min-h-11 max-w-full items-center rounded-sm font-semibold underline-offset-4 hover:underline focus-visible:outline-ring min-[821px]:my-0 min-[821px]:min-h-0">
          {watch.itemName}
        </Link>
        <p className="mt-1.5 flex items-start gap-1.5 text-[13px] text-muted-foreground">
          <Store aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          <span className="sr-only">Store</span>
          {watch.storeName}
        </p>
      </div>
      <div>
        <span className="text-xs text-muted-foreground min-[821px]:sr-only">Current price</span>
        <p className="text-base font-semibold tabular-nums">
          {currentPrice == null ? (
            <><span aria-hidden="true">—</span><span className="sr-only">Unavailable</span></>
          ) : formatPrice(currentPrice)}
        </p>
      </div>
      <div>
        <span className="text-xs text-muted-foreground min-[821px]:sr-only">Target</span>
        <p className="leading-6 tabular-nums">{watch.targetPrice == null ? "No target" : formatPrice(watch.targetPrice)}</p>
      </div>
      <div className="col-span-2 min-[821px]:col-span-1">
        <span className="sr-only">Status</span>
        <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium",
          met ? "bg-emerald-50 text-emerald-800" : "bg-muted")}>
          {met && <ArrowDownRight className="size-3.5" aria-hidden="true" />}
          {statusLabels[status]}
        </span>
      </div>
    </li>
  );
}

function LoadingItems() {
  return (
    <div role="status" className="divide-y divide-border rounded-2xl border border-border">
      <span className="sr-only">Loading your watchlist…</span>
      {[1, 2, 3].map((row) => (
        <div key={row} aria-hidden="true" className={cn("grid grid-cols-2 gap-4 p-4 sm:px-6 min-[821px]:py-5", columns)}>
          <div className="col-span-2 space-y-3 min-[821px]:col-span-1">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
          </div>
          <Skeleton className="h-5 w-16" />
          <Skeleton className="h-5 w-16" />
          <Skeleton className="h-6 w-24" />
        </div>
      ))}
    </div>
  );
}

export default function WatchlistItems() {
  const { subject, watches, isLoading, isRefreshing, error, refresh } = useWatchlist();
  if (!subject) return <ApiErrorState kind="verification-failed" />;
  if (isLoading) return <LoadingItems />;

  const rows = watches?.map((watch) => ({ watch, price: resolveWatchPrice({ watch }) }));
  const needsRefresh = rows?.some(({ price }) => price.status === "refresh-required");
  const loadError = watches ? "Couldn’t refresh. Prices may be out of date." : "Couldn’t load your watchlist.";
  return (
    <div className="space-y-4">
      {isRefreshing && <p role="status" className="sr-only">Refreshing your watchlist…</p>}
      {error && (
        <ApiErrorState
          error={error}
          onRetry={refresh}
          message={error.status === 403 || error.status === 401 ? undefined : loadError}
        />
      )}
      {needsRefresh && !isRefreshing && !error && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4">
          Refresh your watchlist to see current prices.
          <Button variant="outline" onClick={refresh}>Refresh</Button>
        </div>
      )}
      {rows?.length === 0 && !error && (
        <div className="rounded-2xl border border-border px-5 py-12 text-center">
          <Bookmark aria-hidden="true" className="mx-auto mb-4 size-7 text-muted-foreground" />
          <h2 className="text-base font-semibold">Your watchlist is empty</h2>
          <p className="mt-1 mb-5 text-muted-foreground">Choose a product and store to start tracking a price.</p>
          <Link to={APP_ROUTES.products} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
            Browse products
          </Link>
        </div>
      )}
      {rows?.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-border">
          <div aria-hidden="true" className={cn("hidden border-b border-border bg-muted/60 px-6 py-3 text-[13px] min-[821px]:grid", columns)}>
            <span>Product &amp; store</span><span>Current price</span><span>Target</span><span>Status</span>
          </div>
          <ul aria-label="Watched products" className="divide-y divide-border">
            {rows.map(({ watch, price }) => <WatchRow key={watch.id} watch={watch} price={price} />)}
          </ul>
        </div>
      )}
    </div>
  );
}
