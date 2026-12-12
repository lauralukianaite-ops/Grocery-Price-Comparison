import { LoaderCircle, Navigation, Sparkles } from "lucide-react";
import { Button, buttonVariants } from "../../../components/ui/button";
import { Card, CardContent, CardHeader } from "../../../components/ui/card";
import { getBasketDirections } from "../model/basketTravel";
import BasketResultDetails from "./BasketResultDetails";
import CopyBasketLink from "./CopyBasketLink";

export default function BasketResultPanel({
  result, isLoading, error, calculationBlock, includeTravel,
  onCalculate, startingPoint, onExclude, bannedCount = 0, onResetExclusions,
  strictness, onStrictnessChange,
}) {
  const stopCount = result?.stops?.length ?? 0;
  const routeDirections = stopCount > 0 ? getBasketDirections(startingPoint, result) : null;
  const storeLabel = stopCount > 1 ? `${stopCount} stores` : result?.storeName;
  const calculateLabel = isLoading
    ? "Calculating…"
    : result ? "Recalculate basket" : includeTravel ? "Calculate basket" : "Calculate cheapest basket";
  const calculateDisabled = isLoading || Boolean(calculationBlock);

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
            <a className={buttonVariants({ variant: "outline", className: "lg:hidden" })} href="#basket-trip">
              Trip map
            </a>
            <Button type="button" disabled={calculateDisabled} onClick={onCalculate}>
              {isLoading && <LoaderCircle className="animate-spin" aria-hidden="true" />}
              {calculateLabel}
            </Button>
          </div>
        )}
      </CardHeader>
      {(isLoading || error || result || calculationBlock || bannedCount > 0) && (
        <CardContent className="space-y-4 border-t py-4">
          {isLoading && (
            <p role="status" className="text-sm text-muted-foreground">Checking current prices{includeTravel ? " and routes" : ""}…</p>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {calculationBlock && <p role="status" className="text-sm text-muted-foreground">{calculationBlock}</p>}
          {result && (
            <BasketResultDetails
              key={result.id}
              result={result}
              isLoading={calculateDisabled}
              onExclude={onExclude}
              showStoreComparison
              startingPoint={startingPoint}
            />
          )}
          {(bannedCount > 0 || routeDirections || result?.id) && (
            <div className="flex flex-wrap items-center gap-3">
              {result?.id && <CopyBasketLink key={result.id} basketId={result.id} />}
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
