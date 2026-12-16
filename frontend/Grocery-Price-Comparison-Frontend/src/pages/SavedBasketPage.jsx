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
import { classifyApiError, isTransientApiError } from "../shared/api/apiErrors";
import { useApiRead } from "../shared/api/useApiRead";
import ApiErrorState from "../shared/ui/ApiErrorState";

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
  const { pendingAction, forbidden, run } = useSavedBasketRequest(request);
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
  const retryAction = unconfirmedAction?.checked ? unconfirmedAction.kind
    : isTransientApiError(classifyApiError(actionError?.error)) ? actionError?.action : null;
  const hasCheckedPrices = updatedBasket && !pendingAction && !actionError && !unconfirmedAction;
  const actionStatus = pendingAction === "delete" ? "Deleting saved basket…"
    : pendingAction === "recalculate" ? "Recalculating basket…" : "";

  function canChangeBasket(action) {
    return Boolean(currentBasket) && !pendingAction && !forbidden[action]
      && (!unconfirmedAction || (unconfirmedAction.checked && unconfirmedAction.kind === action));
  }

  function showActionFailure(action, failure, message) {
    if (failure?.status === 404) setMissingAfterAction(true);
    else setActionError({ action, error: failure, message });
  }

  function runBasketAction(action, execute, onSuccess, getErrorMessage) {
    setActionError(null);
    setUnconfirmedAction(null);
    return run(action, execute, onSuccess, (failure, uncertain) => {
      if (uncertain) {
        setUnconfirmedAction({ kind: action, basketId: currentBasket.id, checked: false });
        showActionFailure(action, failure, "We couldn't confirm the change. Check the saved basket before trying again.");
      } else {
        showActionFailure(action, failure, getErrorMessage(failure));
      }
    });
  }

  function checkSavedBasket() {
    if (!unconfirmedAction || pendingAction || forbidden.check) return;

    setActionError(null);
    setUnconfirmedAction({ ...unconfirmedAction, checked: false });
    return run("check", (options) => getSavedBasket(savedBasketId, options), (result) => {
      setUpdatedBasket(result);
      if (unconfirmedAction.kind === "recalculate" && result.id !== unconfirmedAction.basketId) {
        setUnconfirmedAction(null);
      } else {
        setUnconfirmedAction({ ...unconfirmedAction, checked: true });
      }
    }, (failure) => showActionFailure("check", failure, "Could not check the saved basket."));
  }

  function recalculate() {
    if (!canRecalculate) return;

    return runBasketAction("recalculate", (options) => {
      const travelRequest = getTravelRequest(travel, point);
      return recalculateSavedBasket(savedBasketId, travelRequest, options);
    }, setUpdatedBasket, getRecalculationErrorMessage);
  }

  function deleteBasket() {
    setDeleteDialogOpen(false);
    if (!canDelete) return;

    return runBasketAction(
      "delete",
      (options) => deleteSavedBasket(savedBasketId, options),
      () => navigate(APP_ROUTES.savedBaskets, { replace: true, state: { basketDeleted: true } }),
      () => "Could not delete this saved basket.",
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
      {!isMissing && <ApiErrorState error={error} message="Could not load this saved basket." onRetry={retry} />}
      {currentBasket && (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">{currentBasket.storeName}</h2>
            <RecalculateBasketAction
              disabled={!canRecalculate}
              retry={canRecalculate && retryAction === "recalculate"}
              isPending={pendingAction === "recalculate"}
              needsTravelConfirmation={needsTravelConfirmation}
              onRecalculate={recalculate}
            />
          </CardHeader>
          <CardContent className="space-y-4">
            {settings.isLoading && <p role="status" className="text-sm">Loading saved travel settings…</p>}
            <ApiErrorState error={settings.error} message="Could not load your saved travel settings."
              onRetry={settings.retry} retryLabel="Retry loading travel settings" />
            {actionError && <ApiErrorState error={actionError.error} message={actionError.message} />}
            {unconfirmedAction && !forbidden.check && (
              <div className="space-y-2">
                {unconfirmedAction.checked && (
                  <p role="status" className="text-sm">
                    The latest check did not confirm the change. The earlier request may still finish.
                  </p>
                )}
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
            <EditBasketCopy key={currentBasket.id} basket={currentBasket} disabled={Boolean(pendingAction)} />
            <BasketResultDetails result={currentBasket} />
          </CardContent>
          <CardFooter className="justify-end">
            <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
              <AlertDialogTrigger render={<Button type="button" variant="ghost" disabled={!canDelete} />}>
                {pendingAction === "delete" ? "Deleting…"
                  : canDelete && retryAction === "delete" ? "Retry deletion" : "Delete saved basket"}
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

function RecalculateBasketAction({ disabled, isPending, retry, needsTravelConfirmation, onRecalculate }) {
  const [open, setOpen] = useState(false);
  const trigger = (
    <Button
      type="button"
      className="w-full sm:w-auto"
      disabled={disabled}
      onClick={needsTravelConfirmation ? undefined : onRecalculate}
    >
      {isPending ? "Recalculating…" : retry ? "Retry recalculation" : "Recalculate with current prices"}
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
    case 403:
      return "You don't have permission to recalculate this basket.";
    default:
      return "Could not recalculate this basket.";
  }
}
