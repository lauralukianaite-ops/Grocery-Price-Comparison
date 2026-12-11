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
