import { create } from "zustand";
import { persist } from "zustand/middleware";
import { normalizeBasketQuantity } from "./basketQuantity.js";

const emptyBasket = { items: [], strictness: "normal", excludedProductIds: [] };

function getProductId(productOrId) {
  const productId =
    typeof productOrId === "object" && productOrId !== null
      ? productOrId.id
      : productOrId;

  return productId === undefined || productId === null
    ? null
    : String(productId);
}

function normalizeBasketItems(items) {
  if (!Array.isArray(items)) {
    return [];
  }

  const normalizedItems = new Map();

  items.forEach((item) => {
    const isBasketLine =
      Object.prototype.hasOwnProperty.call(item ?? {}, "productId") ||
      Boolean(item?.product);
    const productId = getProductId(
      item?.productId ?? item?.product ?? item,
    );

    if (!productId) {
      return;
    }

    const quantity = isBasketLine
      ? normalizeBasketQuantity(item.quantity)
      : 1;
    const existingItem = normalizedItems.get(productId);

    normalizedItems.set(productId, {
      productId,
      quantity: normalizeBasketQuantity(
        (existingItem?.quantity ?? 0) + quantity,
      ),
    });
  });

  return [...normalizedItems.values()];
}

export const useBasketStore = create(
  persist(
    (set) => ({
      ...emptyBasket,
      setStrictness: (strictness) => set({ strictness }),
      setExcludedProductIds: (excludedProductIds) => set({ excludedProductIds }),
      copyBasket: ({ requestItems, strictness, bannedIds }) => {
        if (!Array.isArray(requestItems)) return false;

        const items = normalizeBasketItems(requestItems.map(({ itemId, quantity }) => ({
          productId: itemId,
          quantity,
        })));
        if (items.length === 0 || items.length !== requestItems.length ||
            items.some((item, index) => item.quantity !== requestItems[index].quantity)) return false;

        const matchingMode = typeof strictness === "string" ? strictness.toLowerCase() : "normal";
        set({
          items,
          strictness: ["broad", "normal", "strict"].includes(matchingMode) ? matchingMode : "normal",
          excludedProductIds: bannedIds ?? [],
        });
        return true;
      },
      addProduct: (productOrId, quantity) =>
        set((state) => {
          const productId = getProductId(productOrId);

          if (!productId) {
            return state;
          }

          const existingItemIndex = state.items.findIndex(
            (item) => item.productId === productId,
          );
          const currentQuantity = state.items[existingItemIndex]?.quantity ?? 0;
          const normalizedQuantity = normalizeBasketQuantity(
            quantity === undefined ? currentQuantity + 1 : quantity,
          );

          if (existingItemIndex === -1) {
            return {
              items: [...state.items, { productId, quantity: normalizedQuantity }],
            };
          }

          return {
            items: state.items.map((item, index) =>
              index === existingItemIndex
                ? { productId, quantity: normalizedQuantity }
                : item,
            ),
          };
        }),
      updateProductQuantity: (productOrId, quantity) =>
        set((state) => {
          const productId = getProductId(productOrId);

          return {
            items: state.items.map((item) =>
              item.productId === productId
                ? {
                    ...item,
                    quantity: normalizeBasketQuantity(quantity, item.quantity),
                  }
                : item,
            ),
          };
        }),
      removeProduct: (productOrId) =>
        set((state) => {
          const productId = getProductId(productOrId);
          const items = state.items.filter((item) => item.productId !== productId);

          return items.length > 0 ? { items } : emptyBasket;
        }),
      clearBasket: () => set(emptyBasket),
    }),
    {
      name: "pricebasket-basket",
      version: 3,
      migrate: (persistedState) => ({
        ...persistedState,
        items: normalizeBasketItems(persistedState?.items),
      }),
      partialize: ({ items, strictness, excludedProductIds }) => ({ items, strictness, excludedProductIds }),
    },
  ),
);
