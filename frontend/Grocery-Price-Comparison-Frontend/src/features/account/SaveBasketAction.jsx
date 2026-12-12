import { useRef, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { Link } from "react-router-dom";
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
import { APP_ROUTES } from "../../router/routes";
import { saveBasket } from "./savedBasketsApi";
import { useAccountApi } from "./useAccountApi";

const MAX_NAME_LENGTH = 100;

export default function SaveBasketAction({ basketId }) {
  const { isAuthenticated, user } = useAuth0();
  if (!isAuthenticated) return null;

  return <SaveBasketDialog key={`${user?.sub}:${basketId}`} basketId={basketId} />;
}

function SaveBasketDialog({ basketId }) {
  const request = useAccountApi();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [status, setStatus] = useState({ kind: "idle" });
  const pending = useRef(false);
  const savedLink = useRef(null);
  const trimmedName = name.trim();
  const canSave = trimmedName.length > 0 && trimmedName.length <= MAX_NAME_LENGTH;
  const isSaving = status.kind === "saving";
  const isSaved = status.kind === "saved";

  async function submit(event) {
    event.preventDefault();
    if (!canSave || pending.current || isSaved) return;

    pending.current = true;
    setStatus({ kind: "saving" });
    try {
      await request((options) => saveBasket(basketId, trimmedName, options));
      setStatus({ kind: "saved" });
      setOpen(false);
    } catch (error) {
      setStatus({ kind: "error", message: getSaveErrorMessage(error) });
    } finally {
      pending.current = false;
    }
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
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={MAX_NAME_LENGTH}
                required
                disabled={isSaving}
              />
            </label>
            {status.kind === "error" && <p role="alert" className="text-sm text-destructive">{status.message}</p>}
            <DialogFooter>
              <Button type="submit" disabled={!canSave || isSaving || isSaved}>
                {isSaving ? "Saving…" : "Save basket"}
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
