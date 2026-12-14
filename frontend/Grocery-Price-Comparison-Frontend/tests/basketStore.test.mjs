import assert from "node:assert/strict";
import test from "node:test";

const stored = new Map();
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: {
    localStorage: {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value),
      removeItem: (key) => stored.delete(key),
    },
  },
});

const { useBasketStore } = await import("../src/features/basket/model/basketStore.js");

test("adding from search increases the existing quantity by one", () => {
  const { addProduct, clearBasket } = useBasketStore.getState();
  clearBasket();

  addProduct(101, 3);
  addProduct("101");
  addProduct(102);

  assert.deepEqual(useBasketStore.getState().items, [
    { productId: "101", quantity: 4 },
    { productId: "102", quantity: 1 },
  ]);
});

test("an explicit quantity sets the total and adding stays within the limit", () => {
  const { addProduct, clearBasket } = useBasketStore.getState();
  clearBasket();

  addProduct(101, 3);
  addProduct(101, 2);
  assert.equal(useBasketStore.getState().items[0].quantity, 2);

  addProduct(101, 99);
  addProduct(101);
  assert.equal(useBasketStore.getState().items[0].quantity, 99);
});

test("copying a shared basket saves its requested products and matching settings as the draft", () => {
  const { addProduct, clearBasket, copyBasket } = useBasketStore.getState();
  clearBasket();
  addProduct(200, 1);

  assert.equal(copyBasket({
    requestItems: [{ itemId: 101, quantity: 3 }, { itemId: 102, quantity: 2 }],
    rows: [{ itemId: 900, quantity: 3 }],
    strictness: "Broad",
    bannedIds: [88, 89],
  }), true);

  const draft = {
    items: [{ productId: "101", quantity: 3 }, { productId: "102", quantity: 2 }],
    strictness: "broad",
    excludedProductIds: [88, 89],
  };
  assert.deepEqual(JSON.parse(stored.get("pricebasket-basket")).state, draft);

  assert.equal(copyBasket({ requestItems: [] }), false);
  assert.equal(copyBasket({ requestItems: [{ itemId: 103, quantity: 100 }] }), false);
  assert.deepEqual(JSON.parse(stored.get("pricebasket-basket")).state, draft);

  clearBasket();
  assert.deepEqual(JSON.parse(stored.get("pricebasket-basket")).state, {
    items: [], strictness: "normal", excludedProductIds: [],
  });
});
