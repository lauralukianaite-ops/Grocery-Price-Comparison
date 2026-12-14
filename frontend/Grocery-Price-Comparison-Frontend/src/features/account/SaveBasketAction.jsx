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
  const { pendingAction, run } = useSavedBasketRequest();
  const savedLink = useRef(null);
  const isUnconfirmed = status.kind === "unconfirmed";
  const submittedName = isUnconfirmed ? status.name : name.trim();
  const canSave = !pendingAction && (!isUnconfirmed || status.checked)
    && submittedName.length > 0 && submittedName.length <= MAX_NAME_LENGTH;
  const isSaving = pendingAction === "save";
  const isSaved = status.kind === "saved";

  function showSaved() {
    setStatus({ kind: "saved" });
    setOpen(false);
  }

  function submit(event) {
    event.preventDefault();
    if (!canSave || isSaved) return;

    setStatus(isUnconfirmed ? { ...status, checked: false, message: null } : { kind: "idle" });
    return run("save", (signal) => request((options) => saveBasket(basketId, submittedName, options), signal, "save-basket"), showSaved, (error) => {
      if (error?.name === "TimeoutError") {
        setStatus({ kind: "unconfirmed", name: submittedName, checked: false });
      } else {
        setStatus((previous) => ({
          ...(previous.kind === "unconfirmed" ? previous : { kind: "error" }),
          message: getSaveErrorMessage(error),
        }));
      }
    });
  }

  function checkSavedBaskets() {
    if (!isUnconfirmed || pendingAction) return;

    setStatus({ ...status, checked: false, message: null });
    return run("check", (signal) => request(getSavedBaskets, signal), (baskets) => {
      if (baskets.some((basket) => basket.basketId === basketId && basket.name === submittedName)) {
        showSaved();
      } else {
        setStatus({ ...status, checked: true, message: null });
      }
    }, () => {
      setStatus({ ...status, checked: false, message: "Could not check your saved baskets. Please try again." });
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
                onChange={(event) => setName(event.target.value)}
                maxLength={MAX_NAME_LENGTH}
                required
                disabled={Boolean(pendingAction) || isUnconfirmed}
              />
            </label>
            {isUnconfirmed && (
              <p role="status" className="text-sm">
                {status.checked
                  ? "No matching basket was found. The earlier request may still finish, so trying again could save a duplicate."
                  : "The save timed out. Check your saved baskets before trying again."}
              </p>
            )}
            {status.message && <p role="alert" className="text-sm text-destructive">{status.message}</p>}
            <DialogFooter>
              {isUnconfirmed && (
                <Button type="button" variant="outline" disabled={Boolean(pendingAction)} onClick={checkSavedBaskets}>
                  {pendingAction === "check" ? "Checking…" : "Check saved baskets"}
                </Button>
              )}
              <Button type="submit" disabled={!canSave || isSaved}>
                {isSaving ? "Saving…" : isUnconfirmed && status.checked ? "Try saving again" : "Save basket"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function getSaveErrorMessage(error) {
  if (error?.status === 400) return error.message;
  if (error?.status === 404) return "This basket is unavailable. Calculate it again to save it.";
  return "Could not save this basket. Please try again.";
}
