import { useEffect, useState } from "react";
import { Button } from "../../../components/ui/button";
import { getItemPriceHistory } from "../api/catalogApi";
import ProductPriceHistoryChart from "./ProductPriceHistoryChart";

export default function ProductPriceHistory({ product }) {
  const [request, setRequest] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const isLiveProduct = Number.isInteger(Number(product.id)) && Number(product.id) > 0;
  const productId = product.id;

  useEffect(() => {
    if (!isLiveProduct) return;
    const controller = new AbortController();
    getItemPriceHistory(productId, controller.signal)
      .then((points) => {
        if (!controller.signal.aborted) setRequest({ attempt, points });
      })
      .catch(() => {
        if (!controller.signal.aborted) setRequest({ attempt, failed: true });
      });
    return () => controller.abort();
  }, [productId, isLiveProduct, attempt]);

  if (!isLiveProduct) return <ProductPriceHistoryChart priceHistory={product.priceHistory} />;
  if (request?.attempt !== attempt) {
    return <p className="mt-10 text-sm text-muted-foreground" role="status">Loading price history…</p>;
  }
  if (request.failed) {
    return (
      <div className="mt-10 flex flex-wrap items-center gap-3">
        <p role="alert" className="text-sm text-destructive">Could not load price history.</p>
        <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((previous) => previous + 1)}>Retry</Button>
      </div>
    );
  }
  return <ProductPriceHistoryChart priceHistory={request.points} />;
}
