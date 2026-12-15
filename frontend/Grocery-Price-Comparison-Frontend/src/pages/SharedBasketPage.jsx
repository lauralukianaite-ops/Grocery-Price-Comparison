import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Button, buttonVariants } from "../components/ui/button";
import { Card, CardContent, CardHeader } from "../components/ui/card";
import SaveBasketAction from "../features/account/SaveBasketAction";
import { getBasketResult } from "../features/basket/api/basketSnapshotApi";
import { getReportSelection } from "../features/basket/model/basketPriceReports";
import { useBasketStoreSelection } from "../features/basket/model/useBasketStoreSelection";
import BasketResultDetails from "../features/basket/ui/BasketResultDetails";
import CopyBasketLink from "../features/basket/ui/CopyBasketLink";
import EditBasketCopy from "../features/basket/ui/EditBasketCopy";
import { APP_ROUTES } from "../router/routes";
import NotFoundPage from "./NotFoundPage";

const BASKET_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function SharedBasketResult({ basketId, onRetry }) {
  const [state, setState] = useState({ status: "loading" });

  useEffect(() => {
    const request = new AbortController();
    getBasketResult(basketId, request.signal).then(
      (basket) => {
        if (!request.signal.aborted) setState({ status: "ready", basket });
      },
      () => {
        if (!request.signal.aborted) setState({ status: "error" });
      },
    );
    return () => request.abort();
  }, [basketId]);

  if (state.status === "loading") return <p role="status">Loading basket…</p>;
  if (state.status === "error") {
    return (
      <div className="space-y-3">
        <p role="alert">Could not open this basket. Check the link or try again.</p>
        <Button type="button" variant="outline" onClick={onRetry}>Retry</Button>
      </div>
    );
  }
  return <SharedBasketCard basket={state.basket} />;
}

export function SharedBasketCard({ basket }) {
  const { search } = useLocation();
  const { selectedStore, onSelectStore } = useBasketStoreSelection(basket, () => getReportSelection(basket, search));
  const stopCount = selectedStore.stops?.length ?? 0;
  return (
    <Card className="gap-0 border-primary/25 py-0 shadow-sm">
      <CardHeader className="gap-1 rounded-t-xl bg-primary/[0.04] py-4">
        <h2 className="font-semibold">Basket result</h2>
        <p className="text-sm text-muted-foreground">{stopCount > 1 ? `${stopCount} stores` : selectedStore.storeName}</p>
      </CardHeader>
      <CardContent className="space-y-4 border-t py-4">
        <BasketResultDetails
          result={basket}
          selectedStore={selectedStore}
          onSelectStore={onSelectStore}
          showStoreComparison
        />
        <div className="flex flex-wrap items-center gap-2">
          <CopyBasketLink key={basket.id} basketId={basket.id} />
          <SaveBasketAction basketId={basket.id} />
          <EditBasketCopy basket={basket} />
        </div>
      </CardContent>
    </Card>
  );
}

export default function SharedBasketPage() {
  const { basketId } = useParams();
  const [attempt, setAttempt] = useState(0);
  if (!BASKET_ID.test(basketId ?? "")) return <NotFoundPage />;

  return (
    <main id="main-content" tabIndex="-1" className="mx-auto w-full max-w-3xl space-y-5 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Shared basket</h1>
        <Link to={APP_ROUTES.basket} className={buttonVariants({ variant: "outline" })}>Your basket</Link>
      </div>
      <SharedBasketResult
        key={`${basketId}:${attempt}`}
        basketId={basketId}
        onRetry={() => setAttempt((previous) => previous + 1)}
      />
    </main>
  );
}
