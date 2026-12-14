import { useEffect, useState } from "react";
import { getItemDiscountChecks } from "../api/catalogApi";
import { getProductDiscountPercentage, getVisibleDiscountFlags } from "../catalogProducts";

const noFlags = [];

export function useDiscountChecks(products) {
  const [request, setRequest] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const productsById = new Map(
    products
      .filter((product) => product && getProductDiscountPercentage(product) > 0)
      .map((product) => [String(product.id), product])
      .filter(([id]) => /^[1-9]\d*$/.test(id)),
  );
  const idsKey = [...productsById.keys()].sort().join(",");
  const requestKey = `${idsKey}:${attempt}`;

  useEffect(() => {
    if (!idsKey) return;
    const controller = new AbortController();
    getItemDiscountChecks(idsKey.split(","), controller.signal)
      .then((result) => {
        if (!result || typeof result !== "object" || Array.isArray(result)) {
          throw new Error("Invalid discount response.");
        }
        if (!controller.signal.aborted) setRequest({ key: requestKey, result });
      })
      .catch(() => {
        if (!controller.signal.aborted) setRequest({ key: requestKey, result: null });
      });
    return () => controller.abort();
  }, [idsKey, requestKey]);

  const current = request?.key === requestKey ? request : null;
  const status = !idsKey ? "idle" : !current ? "loading" : current.result ? "ready" : "unavailable";

  function getCheck(itemId) {
    const id = String(itemId);
    const product = productsById.get(id);
    if (!product) return { status: "idle", flags: noFlags };
    if (status !== "ready") return { status, flags: noFlags };

    const result = current.result[id];
    if (!Array.isArray(result)) return { status: "unavailable", flags: noFlags };
    return { status: "ready", flags: getVisibleDiscountFlags(product, result) };
  }

  const unavailable = status === "unavailable" ||
    (status === "ready" && [...productsById.keys()].some((id) => !Array.isArray(current.result[id])));
  return { getCheck, unavailable, retry: () => setAttempt((previous) => previous + 1) };
}

export function getDiscountFlagLabel(flag) {
  return flag.verdict === "False" ? "False discount" : "Exaggerated discount";
}
