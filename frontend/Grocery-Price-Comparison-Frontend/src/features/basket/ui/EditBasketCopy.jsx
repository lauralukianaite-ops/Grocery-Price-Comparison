import { useState } from "react";
import { useNavigate } from "react-router-dom";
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
} from "../../../components/ui/alert-dialog";
import { Button } from "../../../components/ui/button";
import { APP_ROUTES } from "../../../router/routes";
import { useBasketStore } from "../model/basketStore";

export default function EditBasketCopy({ basket, disabled = false }) {
  const navigate = useNavigate();
  const hasDraft = useBasketStore((state) => state.items.length > 0);
  const copyBasket = useBasketStore((state) => state.copyBasket);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [copyError, setCopyError] = useState(false);

  if (!basket.requestItems?.length) return null;

  function editCopy() {
    setDialogOpen(false);
    if (copyBasket(basket)) {
      navigate(APP_ROUTES.basket);
    } else {
      setCopyError(true);
    }
  }

  const trigger = (
    <Button type="button" variant="outline" disabled={disabled} onClick={hasDraft ? undefined : editCopy}>
      Edit a copy
    </Button>
  );

  return (
    <>
      {hasDraft ? (
        <AlertDialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <AlertDialogTrigger render={trigger} />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Replace your current basket?</AlertDialogTitle>
              <AlertDialogDescription>This basket’s items and matching settings will replace your current draft.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction type="button" variant="destructive" disabled={disabled} onClick={editCopy}>
                Replace basket
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : trigger}
      {copyError && (
        <p role="alert" className="w-full text-sm text-destructive">This basket contains items or quantities that can’t be copied into the editor.</p>
      )}
    </>
  );
}
