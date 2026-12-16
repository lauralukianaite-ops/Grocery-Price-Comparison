import { useCallback, useMemo, useState } from "react";
import SaveBasketAction from "../features/account/SaveBasketAction";
import { useSavedTravelSettings } from "../features/account/useSavedTravelSettings";
import { readSavedTravelOverrides } from "../features/account/userTravelSettings";
import BasketResultPanel from "../features/basket/ui/BasketResultPanel";
import BasketRoutePanel from "../features/basket/ui/BasketRoutePanel";
import BasketTravelSettings from "../features/basket/ui/BasketTravelSettings";
import { getBasketStops, getTravelStartingPointProblem, initialTravelSettings } from "../features/basket/model/basketTravel";
import { useBasketCalculation } from "../features/basket/model/useBasketCalculation";
import { useBasketStoreSelection } from "../features/basket/model/useBasketStoreSelection";
import { useLocationStore } from "../features/location";
import ApiErrorState from "../shared/ui/ApiErrorState";
import {
  BasketEmptyState,
  BasketHeader,
  BasketItemsList,
  BasketSummary,
  getBasketEstimatedTotal,
  selectBasketItemCount,
  useBasketProducts,
  useBasketStore,
} from "../features/basket";

export default function BasketPage() {
  const items = useBasketStore((state) => state.items);
  return items.length > 0 ? <BasketDraft items={items} /> : <BasketEmptyState />;
}

function BasketDraft({ items }) {
  const [travel, setTravel] = useState(initialTravelSettings);
  const savedSettings = useSavedTravelSettings({ optional: true });
  const savedTrip = readSavedTravelOverrides(savedSettings.data);
  const maximumStores = 1;
  const [startingPoint, setStartingPoint] = useState(null);
  const [addressDraft, setAddressDraft] = useState(null);
  const location = useLocationStore((state) => state.currentLocation);
  const strictness = useBasketStore((state) => state.strictness);
  const setStrictness = useBasketStore((state) => state.setStrictness);
  const excludedProductIds = useBasketStore((state) => state.excludedProductIds);
  const setExcludedProductIds = useBasketStore((state) => state.setExcludedProductIds);
  const itemCount = useBasketStore(selectBasketItemCount);
  const clearBasket = useBasketStore((state) => state.clearBasket);
  const updateProductQuantity = useBasketStore((state) => state.updateProductQuantity);
  const removeProduct = useBasketStore((state) => state.removeProduct);
  const basketProducts = useBasketProducts(items);
  const visibleIds = new Set(basketProducts.lines.map(({ productId }) => productId));
  const estimatedTotal = getBasketEstimatedTotal(basketProducts.lines);

  const origin = startingPoint ?? location;
  const calculationBlock = getTravelStartingPointProblem(travel, origin, addressDraft);
  const travelOrigin = travel.enabled && !calculationBlock ? origin : null;
  const {
    calculate, result, error, isLoading, isPreparing, catalog, catalogReady, hasCalculated, needsRecalculation,
  } = useBasketCalculation({
    items, travel, location: travelOrigin, maximumStores, onExclusionsChange: setExcludedProductIds,
    strictness,
  });
  const { selectedStore, onSelectStore } = useBasketStoreSelection(result);
  const routeStops = useMemo(() => getBasketStops(selectedStore), [selectedStore]);

  const selectOrigin = useCallback((point) => {
    setStartingPoint(point);
    setAddressDraft(null);
    setTravel((previous) => previous.enabled ? previous : { ...previous, enabled: true });
  }, []);

  function applySavedTravelSettings() {
    if (savedTrip.point) selectOrigin(savedTrip.point);
    setTravel((previous) => ({ ...previous, ...savedTrip.travel }));
  }

  return (
    <main
      id="main-content"
      tabIndex="-1"
      className="mx-auto min-h-screen w-full max-w-[var(--page-content-width)] px-4 py-6 sm:px-6 lg:px-8 xl:px-10"
    >
      <BasketHeader
        itemCount={itemCount}
        productCount={items.length}
        onClearBasket={clearBasket}
      />

      <div className="mt-7 grid items-start gap-6 lg:grid-cols-[minmax(0,1.16fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <BasketResultPanel
            result={result}
            selectedStore={selectedStore}
            onSelectStore={onSelectStore}
            resultActions={result?.id && <SaveBasketAction basketId={result.id} />}
            calculationBlock={calculationBlock}
            includeTravel={travel.enabled}
            isLoading={isLoading}
            isPreparing={isPreparing}
            catalog={catalog}
            catalogReady={catalogReady}
            error={error}
            hasCalculated={hasCalculated}
            needsRecalculation={needsRecalculation}
            startingPoint={travelOrigin}
            onCalculate={() => calculate(excludedProductIds)}
            onDisableTravel={() => setTravel((previous) => ({ ...previous, enabled: false }))}
            onExclude={(itemId) => calculate([...new Set([...excludedProductIds, itemId])])}
            bannedCount={excludedProductIds.length}
            onResetExclusions={() => calculate([])}
            strictness={strictness}
            onStrictnessChange={setStrictness}
          />
          <div className="space-y-3">
            <h2 className="text-lg font-semibold">Your basket items</h2>
            <BasketItemsList
              {...basketProducts}
              unavailableItems={items.filter(({ productId }) => !visibleIds.has(productId))}
              onRetry={basketProducts.retry}
              onQuantityChange={updateProductQuantity}
              onRemove={removeProduct}
            />
          </div>
          <BasketSummary itemCount={itemCount} estimatedTotal={estimatedTotal} />
        </div>
        <aside aria-label="Shopping trip" className="min-w-0 space-y-5">
          <BasketRoutePanel
            point={origin}
            stops={routeStops}
            addressDraft={addressDraft}
            onAddressDraftChange={setAddressDraft}
            onOriginChange={selectOrigin}
          />
          <ApiErrorState
            kind={savedSettings.errorKind}
            message="Saved travel settings are unavailable. You can still enter your trip details below."
            onSignIn={savedSettings.signIn}
            onRetry={savedSettings.retry}
            retryLabel="Retry travel settings"
          />
          <BasketTravelSettings
            settings={travel}
            onSettingsChange={(changes) => setTravel((previous) => ({ ...previous, ...changes }))}
            onUseSavedSettings={savedTrip ? applySavedTravelSettings : undefined}
          />
        </aside>
      </div>
    </main>
  );
}
