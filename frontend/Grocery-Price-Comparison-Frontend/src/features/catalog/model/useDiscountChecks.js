import { useEffect, useMemo, useState } from "react";
import { getItemDiscountChecks } from "../api/catalogApi";
import { getDiscountCheckBatch, getVisibleDiscountFlags } from "../catalogProducts";

const noFlags = [];

export function useDiscountChecks(products, options) {
  const [request, setRequest] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const { productsById, idsKey, offersKey } = useMemo(() => getDiscountCheckBatch(products), [products]);
  // Returning to a previous set of offers must wait for its new check, too.
  const batch = useMemo(() => ({ idsKey, offersKey, attempt }), [idsKey, offersKey, attempt]);

  useEffect(() => {
    if (!batch.idsKey) return;
    const controller = new AbortController();
    getItemDiscountChecks(batch.idsKey.split(","), controller.signal)
      .then((result) => {
        if (!result || typeof result !== "object" || Array.isArray(result)) {
          throw new Error("Invalid discount response.");
        }
        if (!controller.signal.aborted) setRequest({ batch, result });
      })
      .catch(() => {
        if (!controller.signal.aborted) setRequest({ batch, result: null });
      });
    return () => controller.abort();
  }, [batch]);

  const current = request?.batch === batch ? request : null;
  const status = !idsKey ? "idle" : !current ? "loading" : current.result ? "ready" : "unavailable";

  function getCheck(itemId) {
    const id = String(itemId);
    const product = productsById.get(id);
    if (!product) return { status: "idle", flags: noFlags };
    if (status !== "ready") return { status, flags: noFlags };

    const result = current.result[id];
    if (!Array.isArray(result)) return { status: "unavailable", flags: noFlags };
    return { status: "ready", flags: getVisibleDiscountFlags(product, result, options) };
  }

  const unavailable = status === "unavailable" ||
    (status === "ready" && [...productsById.keys()].some((id) => !Array.isArray(current.result[id])));
  return { getCheck, unavailable, retry: () => setAttempt((previous) => previous + 1) };
}
