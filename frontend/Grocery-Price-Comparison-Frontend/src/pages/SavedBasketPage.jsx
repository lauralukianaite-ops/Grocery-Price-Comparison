import { useCallback, useRef, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { Link, useParams } from "react-router-dom";
import { Button, buttonVariants } from "../components/ui/button";
import { Card, CardContent, CardHeader } from "../components/ui/card";
import { AccountRequired } from "../features/account/AccountAccess";
import { getSavedBasket, recalculateSavedBasket } from "../features/account/savedBasketsApi";
import { useAccountApi } from "../features/account/useAccountApi";
import { useSavedTravelSettings } from "../features/account/useSavedTravelSettings";
import { readTripDefaults } from "../features/account/userTravelSettings";
import { getTravelRequest } from "../features/basket/model/basketTravel";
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
  const settings = useSavedTravelSettings();
  const [recalculation, setRecalculation] = useState({ basket: null, isPending: false, error: null });
  const pendingRequest = useRef(false);
  const isMissing = error?.status === 404;
  const currentBasket = recalculation.basket ?? basket;
  const canRecalculate = !settings.isLoading && !settings.error && !recalculation.isPending;

  async function recalculate() {
    if (!canRecalculate || pendingRequest.current) return;

    pendingRequest.current = true;
    setRecalculation((previous) => ({ ...previous, isPending: true, error: null }));
    try {
      const { point, travel } = readTripDefaults(settings.data);
      const travelRequest = getTravelRequest(travel, point);
      const result = await request((options) => recalculateSavedBasket(savedBasketId, travelRequest, options));
      setRecalculation({ basket: result, isPending: false, error: null });
    } catch (failure) {
      setRecalculation((previous) => ({
        ...previous,
        isPending: false,
        error: getRecalculationErrorMessage(failure),
      }));
    } finally {
      pendingRequest.current = false;
    }
  }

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
      {currentBasket && (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">{currentBasket.storeName}</h2>
            <Button type="button" variant="outline" disabled={!canRecalculate} onClick={recalculate}>
              {recalculation.isPending ? "Recalculating…" : "Recalculate with current prices"}
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {settings.isLoading && <p role="status" className="text-sm">Loading saved travel settings…</p>}
            {settings.error && (
              <div className="space-y-2">
                <p role="alert" className="text-sm text-destructive">Could not load your saved travel settings.</p>
                <Button type="button" variant="outline" onClick={settings.retry}>Retry loading travel settings</Button>
              </div>
            )}
            <div aria-live="polite" className="sr-only">
              {recalculation.isPending ? "Recalculating basket…" : recalculation.basket && !recalculation.error && "Basket recalculated."}
            </div>
            {recalculation.error && <p role="alert" className="text-sm text-destructive">{recalculation.error}</p>}
            <BasketResultDetails result={currentBasket} />
          </CardContent>
        </Card>
      )}
    </main>
  );
}

function getRecalculationErrorMessage(error) {
  switch (error?.status) {
    case 400:
      return error.message;
    case 404:
      return "This saved basket is unavailable.";
    case 422:
      return "No store could complete this basket with the current settings.";
    case 503:
      return "Recalculation is temporarily unavailable. Please try again.";
    default:
      return "Could not recalculate this basket. Please try again.";
  }
}
