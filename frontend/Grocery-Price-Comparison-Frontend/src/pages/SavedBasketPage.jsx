import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "../components/ui/alert-dialog";
import { Button, buttonVariants } from "../components/ui/button";
import { Card, CardContent, CardHeader } from "../components/ui/card";
import { AccountRequired } from "../features/account/AccountAccess";
import { deleteSavedBasket, getSavedBasket, recalculateSavedBasket } from "../features/account/savedBasketsApi";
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
  const navigate = useNavigate();
  const request = useAccountApi();
  const load = useCallback(
    (signal) => request((options) => getSavedBasket(savedBasketId, options), signal),
    [request, savedBasketId],
  );
  const { data: basket, isLoading, error, retry } = useApiRead(load);
  const settings = useSavedTravelSettings();
  const [recalculatedBasket, setRecalculatedBasket] = useState(null);
  const [pendingAction, setPendingAction] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [missingAfterAction, setMissingAfterAction] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const pendingRequest = useRef(null);
  const isMissing = missingAfterAction || error?.status === 404;
  const currentBasket = isMissing ? null : recalculatedBasket ?? basket;
  const canRecalculate = !settings.isLoading && !settings.error && !pendingAction;
  const actionStatus = pendingAction === "delete" ? "Deleting saved basket…"
    : pendingAction === "recalculate" ? "Recalculating basket…"
      : recalculatedBasket && !actionError ? "Basket recalculated." : "";

  useEffect(() => () => pendingRequest.current?.abort(), []);

  async function runBasketAction(action, execute, getErrorMessage) {
    if (isMissing || pendingRequest.current) return;

    const controller = new AbortController();
    pendingRequest.current = controller;
    setPendingAction(action);
    setActionError(null);
    try {
      await execute(controller.signal);
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure?.status === 404) {
        setMissingAfterAction(true);
      } else {
        setActionError(getErrorMessage(failure));
      }
    } finally {
      pendingRequest.current = null;
      if (!controller.signal.aborted) setPendingAction(null);
    }
  }

  function recalculate() {
    if (!canRecalculate) return;

    return runBasketAction("recalculate", async (signal) => {
      const { point, travel } = readTripDefaults(settings.data);
      const travelRequest = getTravelRequest(travel, point);
      const result = await request((options) => recalculateSavedBasket(savedBasketId, travelRequest, options), signal);
      signal.throwIfAborted();
      setRecalculatedBasket(result);
    }, getRecalculationErrorMessage);
  }

  function deleteBasket() {
    setDeleteDialogOpen(false);
    return runBasketAction("delete", async (signal) => {
      await request((options) => deleteSavedBasket(savedBasketId, options), signal);
      signal.throwIfAborted();
      navigate(APP_ROUTES.savedBaskets, { replace: true });
    }, () => "Could not delete this saved basket. Please try again.");
  }

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-3xl space-y-5 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">Saved basket</h1>
        <Link to={APP_ROUTES.savedBaskets} className={buttonVariants({ variant: "ghost" })}>Back to saved baskets</Link>
      </header>
      {isLoading && !isMissing && <p role="status">Loading saved basket…</p>}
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
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" disabled={!canRecalculate} onClick={recalculate}>
                {pendingAction === "recalculate" ? "Recalculating…" : "Recalculate with current prices"}
              </Button>
              <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
                <AlertDialogTrigger render={<Button type="button" variant="outline" disabled={Boolean(pendingAction)} />}>
                  {pendingAction === "delete" ? "Deleting…" : "Delete saved basket"}
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete this saved basket?</AlertDialogTitle>
                    <AlertDialogDescription>This removes the basket from your account’s saved list.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction type="button" variant="destructive" onClick={deleteBasket}>
                      Delete saved basket
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {settings.isLoading && <p role="status" className="text-sm">Loading saved travel settings…</p>}
            {settings.error && (
              <div className="space-y-2">
                <p role="alert" className="text-sm text-destructive">Could not load your saved travel settings.</p>
                <Button type="button" variant="outline" onClick={settings.retry}>Retry loading travel settings</Button>
              </div>
            )}
            <div aria-live="polite" className="sr-only">{actionStatus}</div>
            {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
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
    case 422:
      return "No store could complete this basket with the current settings.";
    case 503:
      return "Recalculation is temporarily unavailable. Please try again.";
    default:
      return "Could not recalculate this basket. Please try again.";
  }
}
