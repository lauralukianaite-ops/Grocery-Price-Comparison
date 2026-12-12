import { useCallback } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { Link, useParams } from "react-router-dom";
import { Button, buttonVariants } from "../components/ui/button";
import { Card, CardContent, CardHeader } from "../components/ui/card";
import { AccountRequired } from "../features/account/AccountAccess";
import { getSavedBasket } from "../features/account/savedBasketsApi";
import { useAccountApi } from "../features/account/useAccountApi";
import BasketResultDetails from "../features/basket/ui/BasketResultDetails";
import { APP_ROUTES } from "../router/routes";
import { useApiRead } from "../shared/api/useApiRead";

export default function SavedBasketPage() {
  const { savedBasketId } = useParams();
  const { user } = useAuth0();

  return (
    <AccountRequired>
      <SavedBasket key={`${user?.sub}:${savedBasketId}`} savedBasketId={savedBasketId} />
    </AccountRequired>
  );
}

function SavedBasket({ savedBasketId }) {
  const request = useAccountApi();
  const load = useCallback(
    (signal) => request((options) => getSavedBasket(savedBasketId, options), signal),
    [request, savedBasketId],
  );
  const { data: basket, isLoading, error, retry } = useApiRead(load);
  const isMissing = error?.status === 404;

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-3xl space-y-5 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">Saved basket</h1>
        <Link to={APP_ROUTES.savedBaskets} className={buttonVariants({ variant: "ghost" })}>Back to saved baskets</Link>
      </header>
      {isLoading && <p role="status">Loading saved basket…</p>}
      {isMissing && <p role="alert">This saved basket is unavailable.</p>}
      {error && !isMissing && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">Could not load this saved basket.</p>
          <Button type="button" variant="outline" onClick={retry}>Retry</Button>
        </div>
      )}
      {basket && (
        <Card>
          <CardHeader><h2 className="font-semibold">{basket.storeName}</h2></CardHeader>
          <CardContent className="space-y-4">
            <BasketResultDetails result={basket} />
          </CardContent>
        </Card>
      )}
    </main>
  );
}
