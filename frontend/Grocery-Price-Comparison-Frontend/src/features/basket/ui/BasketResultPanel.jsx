import { LoaderCircle, Navigation, Sparkles } from "lucide-react";
import { useId, useRef } from "react";
import { Button, buttonVariants } from "../../../components/ui/button";
import { Card, CardContent, CardHeader } from "../../../components/ui/card";
import { getBasketDirections } from "../model/basketTravel";
import BasketResultDetails from "./BasketResultDetails";
import CopyBasketLink from "./CopyBasketLink";

export default function BasketResultPanel({
  result, selectedStore = result, onSelectStore, resultActions, isLoading, isPreparing, catalog, catalogReady,
  error, calculationBlock, includeTravel, hasCalculated, needsRecalculation,
  onCalculate, onDisableTravel, startingPoint, onExclude, bannedCount = 0, onResetExclusions,
  strictness, onStrictnessChange,
}) {
  const calculationBlockId = useId();
  const calculateButton = useRef(null);
  const stopCount = selectedStore?.stops?.length ?? 0;
  const routeDirections = stopCount > 0 ? getBasketDirections(startingPoint, selectedStore) : null;
  const storeLabel = stopCount > 1 ? `${stopCount} stores` : selectedStore?.storeName;
  const firstCalculateLabel = includeTravel ? "Calculate basket" : "Calculate cheapest basket";
  const idleLabel = result || hasCalculated ? "Recalculate basket" : firstCalculateLabel;
  const calculateLabel = isLoading ? "Calculating…" : isPreparing ? "Preparing prices…" : idleLabel;
  const calculateDisabled = isLoading || isPreparing || Boolean(calculationBlock);

  function turnOffTravel() {
    onDisableTravel();
    requestAnimationFrame(() => calculateButton.current?.focus());
  }

  return (
    <Card className="gap-0 border-primary/25 py-0 shadow-sm" aria-busy={isLoading}>
      <CardHeader className="flex flex-wrap items-center justify-between gap-4 rounded-t-xl bg-primary/[0.04] py-4">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" aria-hidden="true" />
            <h2 className="font-semibold">Basket result</h2>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {storeLabel ?? "Compare current prices across stores."}
          </p>
        </div>
        {onCalculate && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm font-medium">
              Product matching
              <select
                className="h-8 rounded-md border bg-background px-2 focus-visible:ring-2 focus-visible:ring-ring"
                value={strictness}
                onChange={(event) => onStrictnessChange(event.target.value)}
              >
                <option value="broad">Broad</option>
                <option value="normal">Normal</option>
                <option value="strict">Strict</option>
              </select>
            </label>
            {!calculationBlock && (
              <a className={buttonVariants({ variant: "outline", className: "lg:hidden" })} href="#basket-trip">
                Trip map
              </a>
            )}
            <Button
              ref={calculateButton}
              type="button"
              disabled={calculateDisabled}
              aria-describedby={calculationBlock ? calculationBlockId : undefined}
              onClick={onCalculate}
            >
              {(isLoading || isPreparing) && <LoaderCircle className="animate-spin" aria-hidden="true" />}
              {calculateLabel}
            </Button>
          </div>
        )}
      </CardHeader>
      {(isLoading || isPreparing || catalogReady || error || result || calculationBlock || needsRecalculation || bannedCount > 0) && (
        <CardContent className="space-y-4 border-t py-4">
          {isLoading && (
            <p role="status" className="text-sm text-muted-foreground">Checking current prices{includeTravel ? " and routes" : ""}…</p>
          )}
          {isPreparing && (
            <p role="status" className="text-sm text-muted-foreground">
              {getPreparationMessage(catalog)}
              {catalog?.estimatedSecondsRemaining != null && (
                <> Estimated {catalog.phase === "loading" ? "catalog load" : "index build"} time remaining: {formatWait(catalog.estimatedSecondsRemaining)}.</>
              )}
            </p>
          )}
          {catalogReady && <p role="status" className="text-sm text-muted-foreground">Basket prices are ready. Calculate your basket to continue.</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {needsRecalculation && (
            <p role="status" className="text-sm text-muted-foreground">
              Basket changed. Recalculate to compare stores again.
            </p>
          )}
          {calculationBlock && (
            <div className="space-y-2">
              <p id={calculationBlockId} role="status" className="text-sm text-muted-foreground">{calculationBlock}</p>
              <div className="flex flex-wrap gap-2">
                <a className={buttonVariants({ variant: "outline", size: "sm" })} href="#basket-trip-start">
                  Go to starting point
                </a>
                {onDisableTravel && (
                  <Button type="button" variant="ghost" size="sm" onClick={turnOffTravel}>
                    Turn off travel
                  </Button>
                )}
              </div>
            </div>
          )}
          {result && (
            <BasketResultDetails
              key={result.id}
              result={result}
              selectedStore={selectedStore}
              onSelectStore={onSelectStore}
              isLoading={calculateDisabled}
              onExclude={onExclude}
              showStoreComparison
              startingPoint={startingPoint}
            />
          )}
          {(bannedCount > 0 || routeDirections || result?.id) && (
            <div className="flex flex-wrap items-center gap-3">
              {result?.id && <CopyBasketLink key={result.id} basketId={result.id} />}
              {resultActions}
              {bannedCount > 0 && (
                <Button type="button" variant="outline" disabled={calculateDisabled} onClick={onResetExclusions}>
                  Reset exclusions ({bannedCount})
                </Button>
              )}
              {routeDirections && (
                <a className={buttonVariants({ variant: "outline" })} href={routeDirections} target="_blank" rel="noreferrer">
                  <Navigation aria-hidden="true" /> Open route in Google Maps
                </a>
              )}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

function getPreparationMessage(catalog) {
  if (!catalog) return "Checking whether basket prices are ready…";
  if (catalog.phase === "retrying") return "Preparing basket prices is taking longer. We’ll retry loading the catalog.";
  return "Basket calculation is taking longer while we prepare current prices.";
}

function formatWait(seconds) {
  const minutes = Math.round(seconds / 60);
  if (seconds >= 60) return `about ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  return `about ${seconds} ${seconds === 1 ? "second" : "seconds"}`;
}
