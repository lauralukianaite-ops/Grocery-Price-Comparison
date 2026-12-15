import { Ban, Navigation } from "lucide-react";
import { useId } from "react";
import { Link } from "react-router-dom";
import { Badge } from "../../../components/ui/badge";
import { Button, buttonVariants } from "../../../components/ui/button";
import { getProductRoute } from "../../../router/routes";
import { formatPrice } from "../../catalog/productFormatting";
import { priceReportKey } from "../../price-reports/model/priceReportStore";
import PriceReportIndicator from "../../price-reports/ui/PriceReportIndicator";
import { getBasketRowStore } from "../model/basketPriceReports";
import { getBasketBranchDirections, getBasketRoundTripKm } from "../model/basketTravel";
import BasketStoreComparison from "./BasketStoreComparison";

function SummaryAmount({ label, value }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function BasketCostBreakdown({ basket, roundTripKm }) {
  const hasTravel = Number.isFinite(roundTripKm);

  return (
    <>
      <SummaryAmount label="Groceries" value={formatPrice(basket.groceriesTotal)} />
      <SummaryAmount
        label={hasTravel ? `Travel · ${roundTripKm.toFixed(1)} km round trip` : "Travel"}
        value={hasTravel ? formatPrice(basket.travelCost) : "Not included"}
      />
    </>
  );
}

function BasketBranchDetails({ store, startingPoint }) {
  const address = store.locationAddress?.trim();
  const directions = getBasketBranchDirections(startingPoint, address);
  if (!directions) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
      <div className="min-w-0 wrap-break-word text-sm">
        <p className="text-muted-foreground">Suggested branch</p>
        <p className="font-medium">{address}</p>
      </div>
      <a
        className={buttonVariants({ variant: "outline", size: "sm", className: "h-auto min-h-8 max-w-full whitespace-normal" })}
        href={directions}
        target="_blank"
        rel="noreferrer"
      >
        <Navigation aria-hidden="true" />
        Directions to {store.storeName}
      </a>
    </div>
  );
}

function BasketResultRow({ row, storeName, cheapestItemName, isLoading, onExclude, children }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background p-3">
      <div className="min-w-0 flex-1 basis-32 wrap-break-word">
        <Link className="text-sm font-medium hover:underline" to={getProductRoute(row.itemId)}>
          {row.itemName}
        </Link>
        <p className="mt-1 text-xs text-muted-foreground">{row.quantity} × {formatPrice(row.unitCost)}</p>
        {storeName && <p className="mt-1 text-xs font-medium">{storeName}</p>}
        {cheapestItemName && cheapestItemName !== row.itemName.trim() && (
          <p className="mt-1 text-xs text-muted-foreground">Instead of: {cheapestItemName}</p>
        )}
        {row.verdict === "Exaggerated" && <Badge variant="outline" className="mt-1">Exaggerated discount</Badge>}
        {row.verdict === "False" && <Badge variant="destructive" className="mt-1">False discount</Badge>}
        {children}
      </div>
      <span className="text-sm font-semibold">{formatPrice(row.rowTotal)}</span>
      {onExclude && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ml-auto h-auto min-h-8 max-w-full whitespace-normal text-left"
          disabled={isLoading}
          onClick={() => onExclude(row.itemId)}
          aria-label={`Exclude and recalculate without ${row.itemName}`}
        >
          <Ban aria-hidden="true" />
          Exclude and recalculate
        </Button>
      )}
    </li>
  );
}

export function BasketResultRows({ rows, cheapestRows, stops, storeId, storeName, basketId, isLoading, onExclude }) {
  const cheapestNames = cheapestRows && new Map(cheapestRows.map((row) => [row.position, row.itemName.trim()]));
  const store = { storeId, storeName, stops };
  const seenOffers = new Set();

  return (
    <ul className="space-y-2">
      {rows.map((row) => {
        const rowStore = getBasketRowStore(store, row);
        const offer = priceReportKey(row.itemId, rowStore?.storeId);
        // Several requested products can match one offer. Reopen just one dialog after sign-in.
        const firstMatch = !seenOffers.has(offer);
        seenOffers.add(offer);
        return (
          <BasketResultRow
            key={row.position}
            row={row}
            storeName={stops.length > 1 && rowStore?.storeName}
            cheapestItemName={cheapestNames?.get(row.position)}
            isLoading={isLoading}
            onExclude={onExclude}
          >
            {offer && (
              <div className="mt-1 -ml-2">
                <PriceReportIndicator
                  key={basketId}
                  basketId={basketId}
                  itemId={row.itemId}
                  itemName={row.itemName}
                  storeId={rowStore.storeId}
                  storeName={rowStore.storeName}
                  unitPrice={row.unitCost}
                  priceLabel="Basket price"
                  priceReportCount={row.priceReportCount}
                  allowReturn={firstMatch}
                />
              </div>
            )}
          </BasketResultRow>
        );
      })}
    </ul>
  );
}

export default function BasketResultDetails({
  result, selectedStore = result, onSelectStore, isLoading, onExclude, showStoreComparison, startingPoint,
}) {
  const detailsId = useId();
  const hasStoreChoices = showStoreComparison && Array.isArray(result.alternatives) && result.alternatives.length > 0;
  const isAlternative = selectedStore !== result;
  const stops = selectedStore.stops ?? [];
  const matchedStoreName = stops.length < 2 ? selectedStore.storeName : null;
  const roundTripKm = getBasketRoundTripKm(result);
  const hasTravel = Number.isFinite(roundTripKm);

  return (
    <>
      {selectedStore.routeSearchLimited && (
        <p role="status" className="text-sm text-muted-foreground">
          The route search reached its limit. This is the lowest total among the branches it checked.
        </p>
      )}
      <dl className="grid grid-cols-2 gap-4 rounded-xl border border-primary/20 bg-primary/[0.04] p-4 text-sm sm:grid-cols-3 sm:items-center">
        <div className="col-span-2 sm:col-span-1">
          <dt className="text-muted-foreground">{hasStoreChoices ? "Lowest basket total" : "Basket total"}</dt>
          <dd className="mt-1 text-2xl font-semibold tracking-tight text-primary tabular-nums">{formatPrice(result.grandTotal)}</dd>
        </div>
        {!hasStoreChoices && <BasketCostBreakdown basket={result} roundTripKm={roundTripKm} />}
      </dl>
      {stops.length > 0 ? (
        <ol className="grid gap-2 sm:grid-cols-2" aria-label="Basket stops">
          {stops.map((stop, index) => (
            <li key={stop.storeId} className="flex items-start gap-2.5 rounded-lg border border-border/80 bg-background p-3 text-sm">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {index + 1}
              </span>
              <div>
                <p className="font-medium">{stop.storeName}</p>
                {stop.address && <p className="mt-0.5 text-xs text-muted-foreground">{stop.address}</p>}
              </div>
            </li>
          ))}
        </ol>
      ) : !showStoreComparison && selectedStore.locationAddress && <p className="text-sm">{selectedStore.locationAddress}</p>}
      {showStoreComparison && (
        <BasketStoreComparison
          result={result}
          hasTravel={hasTravel}
          selectedStoreId={selectedStore.storeId}
          onSelectStore={onSelectStore}
          detailsId={detailsId}
        />
      )}
      <div id={detailsId} className="space-y-4">
        {showStoreComparison && (
          <h3 aria-live="polite" aria-atomic="true" className="text-sm font-semibold">
            {matchedStoreName ? `Matched products at ${matchedStoreName}` : "Matched products"}
          </h3>
        )}
        {hasStoreChoices && (
          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border p-3 text-sm">
            <BasketCostBreakdown basket={selectedStore} roundTripKm={getBasketRoundTripKm(selectedStore)} />
          </dl>
        )}
        {showStoreComparison && stops.length === 0 && (
          <BasketBranchDetails store={selectedStore} startingPoint={startingPoint} />
        )}
        <BasketResultRows
          rows={selectedStore.rows}
          cheapestRows={isAlternative ? result.rows : undefined}
          stops={stops}
          storeId={selectedStore.storeId}
          storeName={selectedStore.storeName}
          basketId={result.id}
          isLoading={isLoading}
          onExclude={isAlternative ? undefined : onExclude}
        />
        <p className="text-xs text-muted-foreground">
          {hasStoreChoices ? "Product matches may vary by store." : "Alternatives are matched by product name."}
          {" "}Check sizes and brands before shopping.
        </p>
      </div>
    </>
  );
}
