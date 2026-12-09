import { useState } from "react";
import BasketResultPanel from "../features/basket/ui/BasketResultPanel";
import { useBasketCalculation } from "../features/basket/model/useBasketCalculation";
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
  const [excludedProductIds, setExcludedProductIds] = useState([]);
  const itemCount = useBasketStore(selectBasketItemCount);
  const clearBasket = useBasketStore((state) => state.clearBasket);
  const updateProductQuantity = useBasketStore((state) => state.updateProductQuantity);
  const removeProduct = useBasketStore((state) => state.removeProduct);
  const basketProducts = useBasketProducts(items);
  const visibleIds = new Set(basketProducts.lines.map(({ productId }) => productId));
  const estimatedTotal = getBasketEstimatedTotal(basketProducts.lines);

  const { calculate, result, error, isLoading } = useBasketCalculation({ items, onExclusionsChange: setExcludedProductIds });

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

      <div className="mt-7 space-y-5">
        <BasketResultPanel
          result={result}
          isLoading={isLoading}
          error={error}
          onCalculate={() => calculate(excludedProductIds)}
          onExclude={(itemId) => calculate([...new Set([...excludedProductIds, itemId])])}
          bannedCount={excludedProductIds.length}
          onResetExclusions={() => calculate([])}
        />
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Basket items</h2>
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
    </main>
  );
}
