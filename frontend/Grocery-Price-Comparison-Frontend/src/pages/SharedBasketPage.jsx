import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "../components/ui/alert-dialog";
import { Button, buttonVariants } from "../components/ui/button";
import { Card, CardContent, CardHeader } from "../components/ui/card";
import SaveBasketAction from "../features/account/SaveBasketAction";
import { useBasketStore } from "../features/basket";
import { getBasketResult } from "../features/basket/api/basketSnapshotApi";
import BasketResultDetails from "../features/basket/ui/BasketResultDetails";
import CopyBasketLink from "../features/basket/ui/CopyBasketLink";
import { APP_ROUTES } from "../router/routes";
import NotFoundPage from "./NotFoundPage";

const BASKET_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function EditBasketCopy({ basket }) {
  const navigate = useNavigate();
  const hasDraft = useBasketStore((state) => state.items.length > 0);
  const copyBasket = useBasketStore((state) => state.copyBasket);
  const [copyError, setCopyError] = useState(false);

  if (!basket.requestItems?.length) return null;

  function editCopy() {
    if (copyBasket(basket)) {
      navigate(APP_ROUTES.basket);
    } else {
      setCopyError(true);
    }
  }

  const action = hasDraft ? (
    <AlertDialog>
      <AlertDialogTrigger render={<Button type="button" variant="outline" />}>Edit a copy</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Replace your current basket?</AlertDialogTitle>
          <AlertDialogDescription>The shared basket’s items and matching settings will replace your current draft.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={editCopy}>Replace basket</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  ) : (
    <Button type="button" variant="outline" onClick={editCopy}>Edit a copy</Button>
  );

  return (
    <>
      {action}
      {copyError && <p role="alert" className="w-full text-sm text-destructive">This basket contains items or quantities that can’t be copied into the editor.</p>}
    </>
  );
}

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
  const basket = state.basket;
  const stopCount = basket.stops?.length ?? 0;
  return (
    <Card className="gap-0 border-primary/25 py-0 shadow-sm">
      <CardHeader className="gap-1 rounded-t-xl bg-primary/[0.04] py-4">
        <h2 className="font-semibold">Basket result</h2>
        <p className="text-sm text-muted-foreground">{stopCount > 1 ? `${stopCount} stores` : basket.storeName}</p>
      </CardHeader>
      <CardContent className="space-y-4 border-t py-4">
        <BasketResultDetails result={basket} />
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
