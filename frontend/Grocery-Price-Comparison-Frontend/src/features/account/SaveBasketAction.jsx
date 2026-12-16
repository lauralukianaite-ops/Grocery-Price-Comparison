import { useRef, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { Link, useLocation, useMatch } from "react-router-dom";
import { Button, buttonVariants } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../../components/ui/dialog";
import { Input } from "../../components/ui/input";
import { APP_ROUTES, getBasketResultRoute } from "../../router/routes";
import { classifyApiError, isTransientApiError } from "../../shared/api/apiErrors";
import ApiErrorState from "../../shared/ui/ApiErrorState";
import { isAccountConfigured } from "./authConfig";
import { getSavedBaskets, saveBasket } from "./savedBasketsApi";
import { useAccountApi } from "./useAccountApi";
import { useSavedBasketRequest } from "./useSavedBasketRequest";

const MAX_NAME_LENGTH = 100;

export default function SaveBasketAction({ basketId }) {
  const { isAuthenticated, isLoading, user } = useAuth0();
  const { pathname, search, hash } = useLocation();
  const isDraft = useMatch(APP_ROUTES.basket);
  const returnTo = (isDraft ? getBasketResultRoute(basketId) : pathname) + search + hash;
  if (!isAccountConfigured || isLoading) return null;

  if (!isAuthenticated) {
    return (
      <Link
        to={APP_ROUTES.signIn}
        state={{ returnTo }}
        className={buttonVariants({ variant: "outline" })}
      >
        Sign in to save
      </Link>
    );
  }

  return <SaveBasketDialog key={`${user?.sub}:${basketId}`} basketId={basketId} returnTo={returnTo} />;
}

function SaveBasketDialog({ basketId, returnTo }) {
  const request = useAccountApi({ returnTo });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [status, setStatus] = useState({ kind: "idle" });
  const { pendingAction, forbidden, run } = useSavedBasketRequest(request);
  const savedLink = useRef(null);
  const isUnconfirmed = status.kind === "unconfirmed";
  const submittedName = isUnconfirmed ? status.name : name.trim();
  const blocked = forbidden["save-basket"] || forbidden.check || status.error?.status === 404;
  const canSave = !blocked && !pendingAction && (!isUnconfirmed || status.checked)
    && submittedName.length > 0 && submittedName.length <= MAX_NAME_LENGTH;
  const isSaving = pendingAction === "save-basket";
  const isSaved = status.kind === "saved";
  const canRetry = status.checked || isTransientApiError(classifyApiError(status.error));

  function showSaved() {
    setStatus({ kind: "saved" });
    setOpen(false);
  }

  function submit(event) {
    event.preventDefault();
    if (!canSave || isSaved) return;

    setStatus({ kind: "idle" });
    return run("save-basket", (options) => saveBasket(basketId, submittedName, options), showSaved, (error, uncertain) => {
      setStatus(uncertain
        ? { kind: "unconfirmed", name: submittedName, checked: false, error }
        : { kind: "error", error });
    });
  }

  function checkSavedBaskets() {
    if (!isUnconfirmed || pendingAction || blocked) return;

    setStatus({ ...status, checked: false, error: null });
    return run("check", getSavedBaskets, (baskets) => {
      if (baskets.some((basket) => basket.basketId === basketId && basket.name === submittedName)) {
        showSaved();
      } else {
        setStatus({ ...status, checked: true, error: null });
      }
    }, (error) => {
      setStatus({ ...status, checked: false, error, checkFailed: true });
    });
  }

  return (
    <>
      {isSaved && (
        <Link ref={savedLink} to={APP_ROUTES.savedBaskets} className={buttonVariants({ variant: "outline" })}>
          View saved baskets
        </Link>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        {!isSaved && (
          <DialogTrigger render={<Button type="button" variant="outline" />}>
            Save basket
          </DialogTrigger>
        )}
        <DialogContent finalFocus={() => savedLink.current ?? true}>
          <DialogHeader>
            <DialogTitle>Save basket</DialogTitle>
            <DialogDescription>Give this basket a name so you can find it in your account.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <label className="grid gap-1 text-sm font-medium">
              Basket name
              <Input
                value={isUnconfirmed ? submittedName : name}
                onChange={(event) => {
                  setName(event.target.value);
                  setStatus({ kind: "idle" });
                }}
                maxLength={MAX_NAME_LENGTH}
                required
                disabled={Boolean(pendingAction) || isUnconfirmed || blocked}
              />
            </label>
            {isUnconfirmed && status.checked && (
              <p role="status" className="text-sm">
                No matching basket was found. The earlier request may still finish, so trying again could save a duplicate.
              </p>
            )}
            {status.error && (
              <ApiErrorState error={status.error} message={getSaveErrorMessage(status)} />
            )}
            <DialogFooter>
              {isUnconfirmed && !blocked && (
                <Button type="button" variant="outline" disabled={Boolean(pendingAction)} onClick={checkSavedBaskets}>
                  {pendingAction === "check" ? "Checking…" : "Check saved baskets"}
                </Button>
              )}
              {(!isUnconfirmed || status.checked) && (
                <Button type="submit" disabled={!canSave || isSaved}>
                  {isSaving ? "Saving…" : canRetry ? "Try saving again" : "Save basket"}
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function getSaveErrorMessage({ error, kind, checkFailed }) {
  if (checkFailed) return "Could not check your saved baskets.";
  if (kind === "unconfirmed") return "We couldn't confirm the save. Check your saved baskets before trying again.";
  if (error?.status === 400) return error.message;
  if (error?.status === 404) return "This basket is unavailable. Calculate it again to save it.";
  if (error?.status === 403) return "You don't have permission to save this basket.";
  return "Could not save this basket.";
}
