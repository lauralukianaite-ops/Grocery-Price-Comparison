import { useCallback, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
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
import { Card, CardContent, CardFooter, CardHeader } from "../components/ui/card";
import { AccountRequired } from "../features/account/AccountAccess";
import SavedBasketPriceCheck from "../features/account/SavedBasketPriceCheck";
import { deleteSavedBasket, getSavedBasket, getSavedBaskets, recalculateSavedBasket } from "../features/account/savedBasketsApi";
import { useAccountApi } from "../features/account/useAccountApi";
import { useSavedBasketRequest } from "../features/account/useSavedBasketRequest";
import { useSavedTravelSettings } from "../features/account/useSavedTravelSettings";
import { readTripDefaults } from "../features/account/userTravelSettings";
import { getBasketRoundTripKm, getTravelRequest } from "../features/basket/model/basketTravel";
import BasketResultDetails from "../features/basket/ui/BasketResultDetails";
import EditBasketCopy from "../features/basket/ui/EditBasketCopy";
import { APP_ROUTES } from "../router/routes";
import { useApiRead } from "../shared/api/useApiRead";

export default function SavedBasketPage() {
  const { savedBasketId } = useParams();
  const { state } = useLocation();
  const { user } = useAuth0();
  const accountSubject = user?.sub;
  const initialBasketName = accountSubject && state?.accountSubject === accountSubject
    && state.savedBasketId === savedBasketId && typeof state.basketName === "string"
    ? state.basketName : null;

  return (
    <AccountRequired>
      <SavedBasket
        key={`${accountSubject}:${savedBasketId}`}
        savedBasketId={savedBasketId}
        initialBasketName={initialBasketName}
      />
    </AccountRequired>
  );
}

function SavedBasket({ savedBasketId, initialBasketName }) {
  const navigate = useNavigate();
  const request = useAccountApi();
  const requestName = useAccountApi({ optional: true });
  const load = useCallback(
    (signal) => request((options) => getSavedBasket(savedBasketId, options), signal),
    [request, savedBasketId],
  );
  const { data: basket, isLoading, error, retry } = useApiRead(load);
  const settings = useSavedTravelSettings();
  const { pendingAction, run } = useSavedBasketRequest();
  const [updatedBasket, setUpdatedBasket] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [unconfirmedAction, setUnconfirmedAction] = useState(null);
  const [missingAfterAction, setMissingAfterAction] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const isMissing = missingAfterAction || error?.status === 404;
  const currentBasket = isMissing ? null : updatedBasket ?? basket;
  const loadBasketName = useCallback(async (signal) => {
    const savedBaskets = await requestName(getSavedBaskets, signal);
    return savedBaskets.find(({ id }) => id === Number(savedBasketId))?.name;
  }, [requestName, savedBasketId]);
  const { data: loadedBasketName } = useApiRead(loadBasketName, Boolean(currentBasket) && !initialBasketName);
  const basketName = currentBasket && (initialBasketName || loadedBasketName);
  const { point, travel } = readTripDefaults(settings.data);
  const needsTravelConfirmation = !point && Number.isFinite(getBasketRoundTripKm(currentBasket));
  const canRecalculate = !settings.isLoading && !settings.error && canChangeBasket("recalculate");
  const canDelete = canChangeBasket("delete");
  const hasCheckedPrices = updatedBasket && !pendingAction && !actionError && !unconfirmedAction;
  const actionStatus = pendingAction === "delete" ? "Deleting saved basket…"
    : pendingAction === "recalculate" ? "Recalculating basket…" : "";

  function canChangeBasket(action) {
    return Boolean(currentBasket) && !pendingAction
      && (!unconfirmedAction || (unconfirmedAction.checked && unconfirmedAction.kind === action));
  }

  function showActionFailure(failure, message) {
    if (failure?.status === 404) setMissingAfterAction(true);
    else setActionError(message);
  }

  function runBasketAction(action, execute, onSuccess, getErrorMessage) {
    setActionError(null);
    if (unconfirmedAction) setUnconfirmedAction({ ...unconfirmedAction, checked: false });
    return run(action, execute, (result) => {
      setUnconfirmedAction(null);
      onSuccess(result);
    }, (failure) => {
      if (failure?.name === "TimeoutError") {
        setUnconfirmedAction({ kind: action, basketId: currentBasket.id, checked: false });
      } else {
        showActionFailure(failure, getErrorMessage(failure));
      }
    });
  }

  function checkSavedBasket() {
    if (!unconfirmedAction || pendingAction) return;

    setActionError(null);
    setUnconfirmedAction({ ...unconfirmedAction, checked: false });
    return run("check", load, (result) => {
      setUpdatedBasket(result);
      if (unconfirmedAction.kind === "recalculate" && result.id !== unconfirmedAction.basketId) {
        setUnconfirmedAction(null);
      } else {
        setUnconfirmedAction({ ...unconfirmedAction, checked: true });
      }
    }, (failure) => showActionFailure(failure, "Could not check the saved basket. Please try again."));
  }

  function recalculate() {
    if (!canRecalculate) return;

    return runBasketAction("recalculate", (signal) => {
      const travelRequest = getTravelRequest(travel, point);
      return request((options) => recalculateSavedBasket(savedBasketId, travelRequest, options), signal, "recalculate");
    }, setUpdatedBasket, getRecalculationErrorMessage);
  }

  function deleteBasket() {
    setDeleteDialogOpen(false);
    if (!canDelete) return;

    return runBasketAction(
      "delete",
      (signal) => request((options) => deleteSavedBasket(savedBasketId, options), signal, "delete"),
      () => navigate(APP_ROUTES.savedBaskets, { replace: true, state: { basketDeleted: true } }),
      () => "Could not delete this saved basket. Please try again.",
    );
  }

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen w-full max-w-3xl space-y-5 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 text-3xl font-semibold [overflow-wrap:anywhere]">{basketName || "Saved basket"}</h1>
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
            <RecalculateBasketAction
              disabled={!canRecalculate}
              isPending={pendingAction === "recalculate"}
              needsTravelConfirmation={needsTravelConfirmation}
              onRecalculate={recalculate}
            />
          </CardHeader>
          <CardContent className="space-y-4">
            {settings.isLoading && <p role="status" className="text-sm">Loading saved travel settings…</p>}
            {settings.error && (
              <div className="space-y-2">
                <p role="alert" className="text-sm text-destructive">Could not load your saved travel settings.</p>
                <Button type="button" variant="outline" onClick={settings.retry}>Retry loading travel settings</Button>
              </div>
            )}
            {unconfirmedAction && (
              <div className="space-y-2">
                <p role="status" className="text-sm">
                  {unconfirmedAction.checked
                    ? "The latest check did not confirm the change. The earlier request may still finish."
                    : "The request timed out. Check the saved basket before trying again."}
                </p>
                <Button type="button" variant="outline" disabled={Boolean(pendingAction)} onClick={checkSavedBasket}>
                  {pendingAction === "check" ? "Checking…" : "Check saved basket"}
                </Button>
              </div>
            )}
            <p role="status" className={hasCheckedPrices ? "text-sm font-medium" : "sr-only"}>
              {hasCheckedPrices
                ? <SavedBasketPriceCheck timestamp={updatedBasket.createdAt} showTime />
                : actionStatus}
            </p>
            {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
            <EditBasketCopy key={currentBasket.id} basket={currentBasket} disabled={Boolean(pendingAction)} />
            <BasketResultDetails result={currentBasket} />
          </CardContent>
          <CardFooter className="justify-end">
            <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
              <AlertDialogTrigger render={<Button type="button" variant="ghost" disabled={!canDelete} />}>
                {pendingAction === "delete" ? "Deleting…" : "Delete saved basket"}
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle className="[overflow-wrap:anywhere]">
                    {basketName ? `Delete “${basketName}”?` : "Delete this saved basket?"}
                  </AlertDialogTitle>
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
          </CardFooter>
        </Card>
      )}
    </main>
  );
}

function RecalculateBasketAction({ disabled, isPending, needsTravelConfirmation, onRecalculate }) {
  const [open, setOpen] = useState(false);
  const trigger = (
    <Button
      type="button"
      className="w-full sm:w-auto"
      disabled={disabled}
      onClick={needsTravelConfirmation ? undefined : onRecalculate}
    >
      {isPending ? "Recalculating…" : "Recalculate with current prices"}
    </Button>
  );

  if (!needsTravelConfirmation) return trigger;

  function continueWithoutTravel() {
    setOpen(false);
    onRecalculate();
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={trigger} />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Recalculate without travel?</AlertDialogTitle>
          <AlertDialogDescription>
            This basket includes travel, but your account has no saved starting point. The new total will cover groceries only.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="sm:flex-wrap">
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Link to={APP_ROUTES.account} className={buttonVariants({ variant: "outline" })}>Travel settings</Link>
          <AlertDialogAction type="button" disabled={disabled} onClick={continueWithoutTravel}>
            Continue without travel
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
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
